import type { Prisma } from '@prisma/client'
import prisma, { type Tx } from '../lib/prisma'
import { nameOf } from '../lib/client-names'
import { isItemClosed, isItemWaitingPickup } from '../lib/note-status'
import { messageQueue, type MessageKind } from './message-queue'
import { codeOf, deviceLabel, joinSpanish, money, type Item, type NoteWithItems } from './notes'
import { getSettings, renderTemplate, type AppSettings } from './settings'

/**
 * Los WhatsApp de una nota: qué dicen, a qué número van y a qué aparatos avisan. Al cliente nunca
 * se le dice un precio que no se ha puesto.
 */

export type NoticeKind = Exclude<MessageKind, 'other'>

const TEMPLATE = {
  received: 'templateReceived',
  ready: 'templateReady',
  unrepaired: 'templateUnrepaired',
  declined: 'templateDeclined',
  reminder: 'templateReminder',
  delivered: 'templateDelivered'
} as const satisfies Record<NoticeKind, keyof AppSettings>

/** Última anotación del trabajo realizado, sin la fecha. */
function lastWork(workDone: string | null): string | null {
  if (!workDone) return null
  const last = workDone.trim().split('\n').pop() ?? ''
  return last.replace(/^\[[^\]]*\]\s*/, '').trim() || null
}

/**
 * Lo que se le va a cobrar por ese aparato, o null si todavía no se sabe. La revisión no es el
 * costo de la reparación: solo cuenta si se regresa sin reparar.
 */
function chargeOf(item: Item): number | null {
  if (item.status === 'unrepairable') return Number(item.finalCost ?? item.estimatedCost ?? 0)
  if (item.finalCost !== null) return Number(item.finalCost)
  return item.rework ? 0 : null
}

/** "COSTO: $850.00", "REVISIÓN: $150.00" o nada si no hay qué decir */
function chargeLine(item: Item): string | null {
  const charge = chargeOf(item)
  if (item.status === 'unrepairable') return charge ? `REVISIÓN: ${money(charge)}` : null
  if (item.rework && !charge) return 'COSTO: Sin costo (garantía)'
  return charge === null ? null : `COSTO: ${money(charge)}`
}

/**
 * Datos para las plantillas de WhatsApp, de uno o varios aparatos.
 * Con un aparato: {aparato} = "Celular Apple", {falla} = "batería".
 * Con varios: {aparato} = "Celular Apple y Laptop HP", y {aparatos} trae la
 * lista con la falla de cada uno.
 */
function itemVars(note: NoteWithItems, items: Item[]): Record<string, string | null> {
  const labels = items.map((i) => deviceLabel(i) || 'Aparato')
  const single = items.length === 1
  const title = (it: Item, idx: number): string =>
    single ? `APARATO: ${labels[idx]}` : `APARATO ${codeOf(note, it)}: ${labels[idx]}`
  // Lo que dejó con el aparato va en su bloque ("DEJÓ: Control, Base"): así el cliente
  // tiene por escrito qué dejó
  const aparatos = items
    .map((it, idx) =>
      [title(it, idx), `FALLA: ${it.defect}`, it.accessories && `DEJÓ: ${it.accessories}`]
        .filter(Boolean)
        .join('\n')
    )
    .join('\n')
  const work = items
    .map((it, idx) => {
      const w = lastWork(it.workDone)
      return w ? (single ? w : `${labels[idx]}: ${w}`) : null
    })
    .filter(Boolean)
  /** Un bloque por aparato. `sayState`: el mensaje no dice ya que va sin reparar */
  const blocks = (sayState: boolean): string =>
    items
      .map((it, idx) => {
        const unrepaired = it.status === 'unrepairable'
        const state = it.declined ? 'SIN REPARAR, COMO QUEDAMOS' : 'NO TUVO ARREGLO'
        const done = lastWork(it.workDone)
        return [
          title(it, idx),
          `FALLA: ${it.defect}`,
          unrepaired ? sayState && state : done && `TRABAJO: ${done}`,
          chargeLine(it)
        ]
          .filter(Boolean)
          .join('\n')
      })
      .join('\n\n')

  // El total solo se dice si ya se sabe lo de todos
  const charges = items.map(chargeOf)
  const total = charges.includes(null)
    ? null
    : charges.reduce<number>((sum, c) => sum + (c ?? 0), 0)
  return {
    entregados: deliveredText(note, items, labels),
    folio: single ? codeOf(note, items[0]) : note.ticketNumber,
    listos: blocks(true),
    sin_arreglo: blocks(false),
    // Con un solo aparato ya va en su COSTO
    total: single || !total ? null : money(total),
    aparato: joinSpanish(labels),
    falla: single
      ? items[0].defect
      : items.map((it, idx) => `${it.defect} (${labels[idx]})`).join(', '),
    aparatos,
    notas: items
      .map((i) => i.notes)
      .filter(Boolean)
      .join('\n'),
    trabajo: work.join('; ') || null,
    costo: total ? money(total) : null,
    ...depositVars(note, total),
    listo_desde: readySince(items)
  }
}

/**
 * Al entregar: con un solo aparato en la nota, "Tu … fue entregado."; si se llevan todos juntos,
 * una sola línea; si no, un renglón por aparato. Lo que va sin reparar se dice.
 */
function deliveredText(note: NoteWithItems, items: Item[], labels: string[]): string {
  const unrepaired = (it: Item): boolean => it.status === 'unrepairable'
  if (note.items.length === 1)
    return unrepaired(items[0])
      ? `Te regresamos tu ${labels[0]} sin reparar.`
      : `Tu ${labels[0]} fue entregado.`
  const ids = new Set(items.map((i) => i.id))
  const active = note.items.filter((i) => i.status !== 'cancelled')
  if (active.length > 1 && active.every((i) => ids.has(i.id)) && !items.some(unrepaired))
    return `Se entregaron tus ${active.length} equipos.`
  return [
    items.length === 1 ? 'Se entregó:' : 'Se entregaron:',
    ...items.map(
      (it, idx) =>
        `APARATO ${codeOf(note, it)}: ${labels[idx]}${unrepaired(it) ? ' (sin reparar)' : ''}`
    )
  ].join('\n')
}

/** {anticipo} y {resta}: solo si dejó anticipo y todavía no se descuenta. */
function depositVars(
  note: { deposit: Prisma.Decimal | null; depositUsedAt: Date | null },
  total: number | null
): { anticipo: string | null; resta: string | null } {
  if (!note.deposit || note.depositUsedAt) return { anticipo: null, resta: null }
  const deposit = Number(note.deposit)
  return {
    anticipo: money(deposit),
    resta: total === null ? null : money(Math.max(0, total - deposit))
  }
}

/** "20/12/2026": desde cuándo está listo el aparato que lleva más tiempo esperando. */
function readySince(items: Item[]): string | null {
  const dates = items
    .map((i) => i.readyAt ?? i.notifiedAt)
    .filter((d): d is Date => !!d)
    .sort((a, b) => a.getTime() - b.getTime())
  return dates[0]
    ? dates[0].toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null
}

/** Número al que se le avisa en esta nota: el que se eligió, o el principal del cliente. */
export function contactOf(note: NoteWithItems): { phone: string | null; country: 'mx' | 'us' } {
  const country = (note.contactPhone && note.contactCountry) || note.client.phoneCountry
  return {
    phone: note.contactPhone || note.client.phone || null,
    country: country === 'us' ? 'us' : 'mx'
  }
}

export async function noticeText(
  note: NoteWithItems,
  kind: NoticeKind,
  items: Item[],
  settings?: AppSettings
): Promise<string> {
  const s = settings ?? (await getSettings())
  return renderTemplate(s[TEMPLATE[kind]], {
    ...itemVars(note, items),
    // Se saluda a quien trajo el equipo, aunque la nota esté en la ficha de otra persona
    nombre: nameOf(note),
    horario: s.businessHours,
    taller: s.businessName
  })
}

/** Los que le dicen que venga por su equipo: se sabe de cada aparato si de verdad salió */
const PICKUP: MessageKind[] = ['ready', 'unrepaired', 'declined', 'reminder']

/** Pone el aviso en la cola. Devuelve el id del mensaje, o null si no hay a quién mandarlo. */
export async function sendNotice(
  note: NoteWithItems,
  kind: NoticeKind,
  items: Item[],
  settings?: AppSettings
): Promise<string | null> {
  const contact = contactOf(note)
  if (!contact.phone || items.length === 0) return null
  const id = await messageQueue.enqueue({
    to: contact.phone,
    phoneCountry: contact.country,
    serviceNoteId: note.id,
    kind,
    withLogo: kind === 'received',
    message: await noticeText(note, kind, items, settings)
  })
  if (PICKUP.includes(kind)) await linkNotice(prisma, id, items)
  return id
}

export async function linkNotice(tx: Tx, messageId: string, items: Item[]): Promise<void> {
  await tx.noteItem.updateMany({
    where: { id: { in: items.map((i) => i.id) } },
    data: { noticeMessageId: messageId }
  })
}

/** Qué aviso le toca a un aparato que espera a que lo recojan */
export const noticeKindOf = (item: Item): 'ready' | 'unrepaired' | 'declined' =>
  item.status !== 'unrepairable' ? 'ready' : item.declined ? 'declined' : 'unrepaired'

/** Los aparatos, juntos por el aviso que les toca (uno por mensaje) */
export function byNotice(items: Item[]): [ReturnType<typeof noticeKindOf>, Item[]][] {
  return (['ready', 'unrepaired', 'declined'] as const)
    .map((kind): [typeof kind, Item[]] => [kind, items.filter((i) => noticeKindOf(i) === kind)])
    .filter(([, list]) => list.length > 0)
}

/**
 * El aparato cambió y su aviso todavía no sale (WhatsApp desconectado, o se deshizo enseguida): ya
 * no se manda. Si el mensaje era de varios, a los demás les vuelve a faltar aviso.
 */
export async function cancelNotices(tx: Tx, items: Pick<Item, 'noticeMessageId'>[]): Promise<void> {
  const ids = [...new Set(items.map((i) => i.noticeMessageId))].filter((id) => id !== null)
  for (const id of ids) {
    const message = await tx.whatsAppMessage.findUnique({ where: { id }, select: { kind: true } })
    const { count } = await tx.whatsAppMessage.updateMany({
      where: { id, status: 'pending' },
      data: {
        status: 'failed',
        errorMessage: 'Se canceló antes de salir',
        dismissedAt: new Date()
      }
    })
    if (count === 0) continue
    await tx.noteItem.updateMany({
      where: { noticeMessageId: id },
      data:
        message?.kind === 'reminder'
          ? { noticeMessageId: null, remindedAt: null, reminderCount: { decrement: 1 } }
          : { noticeMessageId: null, notifiedAt: null }
    })
  }
}

/**
 * Se corrigió el cliente o el número: lo que todavía no sale (WhatsApp desconectado) va al nuevo.
 * Si ya no tiene número, no se manda.
 */
export async function redirectPending(
  tx: Tx,
  noteId: string,
  phone: string | null,
  country: string | null,
  [before, after]: [string, string] = ['', '']
): Promise<void> {
  const pending = await tx.whatsAppMessage.findMany({
    where: { serviceNoteId: noteId, status: 'pending' }
  })
  for (const m of pending)
    await tx.whatsAppMessage.update({
      where: { id: m.id },
      data: phone
        ? {
            to: phone,
            phoneCountry: country === 'us' ? 'us' : 'mx',
            message: before ? m.message.replaceAll(before, after) : m.message
          }
        : {
            status: 'failed',
            errorMessage: 'La nota ya no tiene teléfono',
            dismissedAt: new Date()
          }
    })
}

/* ------------------------------------------------------------------ */
/*  A mano                                                             */
/* ------------------------------------------------------------------ */

const MANUAL_LABEL: Record<NoticeKind, string> = {
  ready: 'Ya está listo',
  unrepaired: 'No tuvo arreglo',
  declined: 'Te espera sin reparar',
  reminder: 'Recordatorio para que pase',
  received: 'Recibimos tu equipo',
  delivered: 'Entregado'
}

export function manualItems(note: NoteWithItems, kind: NoticeKind): Item[] {
  const waiting = note.items.filter(isItemWaitingPickup)
  switch (kind) {
    case 'received':
      return note.items.some((i) => !isItemClosed(i)) ? note.items : []
    case 'reminder':
      return waiting
    case 'delivered':
      return note.items.filter((i) => !!i.deliveredAt)
    default:
      return waiting.filter((i) => noticeKindOf(i) === kind)
  }
}

/** Los mensajes que se pueden mandar a mano ahora, el que más hace falta primero. */
export async function manualTexts(
  note: NoteWithItems
): Promise<{ kind: NoticeKind; label: string; message: string }[]> {
  const settings = await getSettings()
  const out: { kind: NoticeKind; label: string; message: string }[] = []
  for (const kind of Object.keys(MANUAL_LABEL) as NoticeKind[]) {
    const items = manualItems(note, kind)
    if (items.length === 0) continue
    out.push({
      kind,
      label: MANUAL_LABEL[kind],
      message: await noticeText(note, kind, items, settings)
    })
  }
  return out
}
