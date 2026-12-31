import { Request, Response } from 'express'
import { z } from 'zod'
import { Prisma, type ServiceNote } from '@prisma/client'
import prisma, { type Tx } from '../lib/prisma'
import { badRequest, notFound } from '../lib/errors'
import { nameOf } from '../lib/client-names'
import {
  parse,
  optionalText,
  requiredText,
  optionalMoney,
  phone10,
  phoneCountry,
  RANGE_ERROR,
  rangeFields,
  validRange
} from '../lib/validate'
import {
  isItemClosed,
  isItemDeliverable,
  isItemWaitingPickup,
  nextLetter,
  oldInShopCutoff
} from '../lib/note-status'
import { deviceOf } from '../middleware/auth'
import { loadPending, PENDING_KINDS, pendingWhere, rangeWhere } from '../services/pending'
import { nextTicket } from '../services/ticket'
import { ensureCatalogEntries, splitList } from '../services/catalog'
import { getSettings } from '../services/settings'
import { audit } from '../services/audit'
import { hasDeposit, nothingLeft, returnDeposit } from '../services/deposit'
import { keepItem } from '../services/keep'
import { chainCode, inShopNow, lastDelivery, warrantyChain } from '../services/warranty-chain'
import { nameOnNote, noteContact, registerClient } from '../services/note-client'
import { saveRemoved } from '../services/removed-items'
import { noteWhere } from '../services/note-search'
import {
  cancelNotices,
  contactOf,
  noticeKindOf,
  redirectPending,
  sendNotice
} from '../services/note-messages'
import {
  codeOf,
  deviceLabel,
  findItem,
  findLiveNote,
  joinSpanish,
  LIVE,
  loadDetail,
  money,
  refreshNote,
  technicianSelect,
  type Item
} from '../services/notes'
import { readItems, rememberItemUndo } from '../services/undo'
import { countFailedNotices, reminderWhere } from './note-messages'

const MAX_ITEMS = 10

const listInclude = {
  client: { select: { id: true, name: true, phone: true, phoneCountry: true } },
  receivedBy: technicianSelect,
  items: {
    orderBy: [{ position: 'asc' }, { letter: 'asc' }],
    include: { repairedBy: technicianSelect, warranty: true }
  }
} satisfies Prisma.ServiceNoteInclude

function stamp(): string {
  return new Date().toLocaleString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/** Agrega una línea con fecha al historial de trabajo realizado. */
function appendWork(current: string | null, entry: string | null | undefined): string | undefined {
  if (!entry) return undefined
  const line = `[${stamp()}] ${entry}`
  return current ? `${current}\n${line}` : line
}

async function checkTechnician(id: string | null | undefined): Promise<void> {
  if (!id) return
  const tech = await prisma.technician.findUnique({ where: { id } })
  if (!tech) throw badRequest('El técnico seleccionado no existe')
}

/* ------------------------------------------------------------------ */
/*  Lista y detalle                                                    */
/* ------------------------------------------------------------------ */

const SUMMARY_STATUSES = ['pending', 'completed', 'delivered', 'cancelled'] as const
/** Las que siguen en el taller (en reparación o esperando al cliente) */
const IN_SHOP = ['pending', 'completed']

/** El filtro de fecha y el de los botones de la barra de pendientes: van en la lista y en su conteo */
const filterFields = { ...rangeFields, pending: z.enum(PENDING_KINDS).optional() }

const listFields = z.object({
  ...filterFields,
  status: z.enum(SUMMARY_STATUSES).optional(),
  /**
   * old: sin entregar y recibidas hace más de 90 días (pestaña "+90 días");
   * recent: recibidas en los últimos 90 días (En taller y Listos, sin lo viejo).
   */
  age: z.enum(['recent', 'old']).optional(),
  deviceType: z.string().trim().optional(),
  clientId: z.string().trim().optional(),
  q: z.string().trim().optional(),
  sortOrder: z.enum(['asc', 'desc']).catch('desc'),
  /** Para "Cargar más": el `nextCursor` de la página anterior */
  cursor: z.string().optional(),
  /**
   * Para recargar en vivo sin perder lo ya cargado: trae todo desde el principio
   * hasta esa nota (incluida), aunque hayan llegado notas nuevas.
   */
  through: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(500).catch(50)
})
const listQuery = listFields.refine(validRange, RANGE_ERROR)
const countQuery = z.object(filterFields).refine(validRange, RANGE_ERROR)

function decodeCursor(cursor: string): { date: Date; id: string } {
  const [ms, id] = cursor.split('_')
  const date = new Date(Number(ms))
  if (!id || Number.isNaN(date.getTime())) throw badRequest('Página inválida')
  return { date, id }
}

/**
 * Notas de la más reciente a la más vieja (o al revés), de 50 en 50. Devuelve
 * `nextCursor` si hay más.
 */
export async function listNotes(req: Request, res: Response): Promise<void> {
  const query = parse(listQuery, req.query)
  const and: Prisma.ServiceNoteWhereInput[] = [LIVE]

  if (query.status) and.push({ status: query.status })
  if (query.age === 'old') and.push({ status: { in: IN_SHOP }, date: { lt: oldInShopCutoff() } })
  if (query.age === 'recent') and.push({ date: { gte: oldInShopCutoff() } })
  if (query.clientId) and.push({ clientId: query.clientId })
  if (query.deviceType) and.push({ items: { some: { deviceType: query.deviceType } } })
  if (query.q) and.push(noteWhere(query.q))
  if (query.pending) and.push(pendingWhere(query.pending))
  // En "Entregados" el periodo es por el día que se entregó; en lo demás, por el que se recibió
  and.push(rangeWhere(query, query.status === 'delivered' ? 'deliveredAt' : 'date'))
  if (query.cursor) {
    const c = decodeCursor(query.cursor)
    const op = query.sortOrder === 'desc' ? 'lt' : 'gt'
    and.push({ OR: [{ date: { [op]: c.date } }, { date: c.date, id: { [op]: c.id } }] })
  }

  let limit = query.limit
  if (query.through) {
    const c = decodeCursor(query.through)
    const op = query.sortOrder === 'desc' ? 'gte' : 'lte'
    const strict = query.sortOrder === 'desc' ? 'gt' : 'lt'
    and.push({ OR: [{ date: { [strict]: c.date } }, { date: c.date, id: { [op]: c.id } }] })
    limit = 1000
  }

  const rows = await prisma.serviceNote.findMany({
    where: { AND: and },
    include: listInclude,
    orderBy: [{ date: query.sortOrder }, { id: query.sortOrder }],
    take: limit + 1
  })
  const notes = rows.slice(0, limit)
  const last = notes[notes.length - 1]
  let nextCursor: string | null = null
  if (last && (rows.length > limit || query.through)) {
    // Con `through` se pregunta aparte si hay más después de la última
    const more =
      rows.length > limit ||
      (await prisma.serviceNote.count({
        where: {
          AND: [
            ...and.slice(0, -1),
            {
              OR: [
                { date: { [query.sortOrder === 'desc' ? 'lt' : 'gt']: last.date } },
                { date: last.date, id: { [query.sortOrder === 'desc' ? 'lt' : 'gt']: last.id } }
              ]
            }
          ]
        }
      })) > 0
    if (more) nextCursor = `${last.date.getTime()}_${last.id}`
  }
  res.json({ notes, nextCursor })
}

/**
 * Cuántas notas hay en cada pestaña de la lista. `pending` y `completed` no cuentan
 * las de más de 90 días: esas van en `old` (pestaña "+90 días"). Con el mismo filtro que la
 * lista, para que cada número sea lo que se ve al abrir su pestaña.
 */
export async function countNotes(req: Request, res: Response): Promise<void> {
  const query = parse(countQuery, req.query)
  const kind = query.pending ? pendingWhere(query.pending) : {}
  const where = { AND: [LIVE, kind, rangeWhere(query)] }
  const [groups, oldGroups, delivered] = await Promise.all([
    prisma.serviceNote.groupBy({ by: ['status'], where, _count: { _all: true } }),
    prisma.serviceNote.groupBy({
      by: ['status'],
      where: { AND: [where, { status: { in: IN_SHOP }, date: { lt: oldInShopCutoff() } }] },
      _count: { _all: true }
    }),
    prisma.serviceNote.count({
      where: { AND: [LIVE, kind, { status: 'delivered' }, rangeWhere(query, 'deliveredAt')] }
    })
  ])
  const counts: Record<string, number> = Object.fromEntries(SUMMARY_STATUSES.map((s) => [s, 0]))
  let total = 0
  for (const g of groups) {
    counts[g.status] = g._count._all
    total += g._count._all
  }
  let old = 0
  for (const g of oldGroups) {
    counts[g.status] -= g._count._all
    old += g._count._all
  }
  res.json({ ...counts, delivered, old, total })
}

/**
 * La barra de pendientes de Notas y la campana del menú: lo que falta de lo que entró en el
 * periodo, y los avisos de hoy (a quién recordarle y qué WhatsApp no salió). Sin dinero.
 */
export async function pendingNotes(req: Request, res: Response): Promise<void> {
  const query = parse(countQuery, req.query)
  const reminders = await reminderWhere()
  const [pending, remind, failedNotices] = await Promise.all([
    loadPending({ from: query.from ?? null, to: query.to ?? null }),
    prisma.serviceNote.count({ where: reminders.where }),
    countFailedNotices()
  ])
  res.json({ ...pending, remind, remindDays: reminders.days, failedNotices })
}

export async function getNote(req: Request, res: Response): Promise<void> {
  res.json(await loadDetail(String(req.params.id)))
}

/* ------------------------------------------------------------------ */
/*  Crear                                                              */
/* ------------------------------------------------------------------ */

/** Lo que dejó con el aparato, limpio: "Control, Base" (sin comas de más ni repetidos) */
const accessoriesText = optionalText(300).transform((v) =>
  v ? splitList(v).join(', ') || null : null
)

const itemSchema = z.object({
  deviceType: optionalText(120),
  brand: requiredText('Falta la marca', 120),
  model: optionalText(120),
  serialNumber: optionalText(120),
  defect: requiredText('Falta la falla', 500),
  notes: optionalText(2000),
  estimatedCost: optionalMoney,
  /** Lo que dejó con el aparato: "Control, Base" */
  accessories: accessoriesText
})
type ItemInput = z.infer<typeof itemSchema>

/** Valida la lista de aparatos; los errores dicen de qué aparato son ("Aparato B: falta la falla"). */
function parseItems(raw: unknown, firstLetter = 'A'): ItemInput[] {
  if (!Array.isArray(raw) || raw.length === 0) throw badRequest('Agrega al menos un aparato')
  if (raw.length > MAX_ITEMS) throw badRequest(`Máximo ${MAX_ITEMS} aparatos por nota`)
  const start = firstLetter.charCodeAt(0)
  return raw.map((r, i) => {
    const result = itemSchema.safeParse(r ?? {})
    if (result.success) return result.data
    const msg = result.error.issues[0]?.message ?? 'Datos inválidos'
    if (raw.length === 1) throw badRequest(msg)
    const letter = String.fromCharCode(start + i)
    throw badRequest(`Aparato ${letter}: ${msg.charAt(0).toLowerCase()}${msg.slice(1)}`)
  })
}

/** A qué número se avisa: uno del cliente, o uno nuevo que se le agrega */
const contactFields = {
  contactCountry: phoneCountry.optional(),
  /** Es de otro cliente y ya se le avisó a quien hace la nota: se usa solo aquí */
  contactShared: z.boolean().default(false)
}

/** De quién es la nota */
const clientFields = {
  /** Un cliente registrado… */
  clientId: optionalText(60),
  /** …o uno nuevo, que se registra junto con la nota */
  newClient: z
    .object({
      name: requiredText('Falta el nombre del cliente', 120),
      /** Vacío: no tiene teléfono */
      phone: phone10.nullish(),
      phoneCountry
    })
    .optional(),
  /** Quién lo trae, si no es el de la ficha (vino su hijo y dio el teléfono de ella) */
  clientName: optionalText(120),
  receivedById: optionalText(60),
  contactPhone: phone10.optional(),
  ...contactFields
}

const createSchema = z.object({
  ...clientFields,
  items: z.unknown(),
  sendWhatsApp: z.boolean().default(true),
  /** Anticipo (opcional): casi nunca se pide, pero hay quien lo deja */
  deposit: optionalMoney
})

async function createItems(
  tx: Tx,
  noteId: string,
  items: ItemInput[],
  usedLetters: string[],
  startPosition: number
): Promise<void> {
  const used = [...usedLetters]
  for (const [idx, it] of items.entries()) {
    const officialType =
      (await ensureCatalogEntries(tx, it.deviceType, it.brand, it.defect)) ?? it.deviceType
    const letter = nextLetter(used)
    used.push(letter)
    await tx.noteItem.create({
      data: {
        noteId,
        letter,
        position: startPosition + idx,
        deviceType: officialType,
        brand: it.brand,
        model: it.model,
        serialNumber: it.serialNumber,
        defect: it.defect,
        notes: it.notes,
        estimatedCost: it.estimatedCost,
        accessories: it.accessories
      }
    })
  }
}

/** El cliente, el número y el nombre con los que queda una nota (nueva o corregida). */
async function clientOfNote(
  tx: Tx,
  data: z.infer<z.ZodObject<typeof clientFields>>,
  device: string
): Promise<Pick<ServiceNote, 'clientId' | 'clientName' | 'contactPhone' | 'contactCountry'>> {
  const client = data.newClient
    ? await registerClient(tx, data.newClient, device)
    : await tx.client.findFirst({ where: { id: data.clientId ?? '', ...LIVE } })
  if (!client) throw notFound('Cliente no encontrado')
  const contact = await noteContact(tx, client, data)
  return {
    clientId: client.id,
    clientName: await nameOnNote(tx, client, data.clientName),
    contactPhone: contact.phone,
    contactCountry: contact.country
  }
}

export async function createNote(req: Request, res: Response): Promise<void> {
  const data = parse(createSchema, req.body)
  if (!data.clientId && !data.newClient) throw badRequest('Falta el cliente')
  const items = parseItems(data.items)
  await checkTechnician(data.receivedById)

  // Todo o nada: cliente, catálogo, folio, nota y aparatos se guardan juntos
  const noteId = await prisma.$transaction(async (tx) => {
    const client = await clientOfNote(tx, data, deviceOf(req))
    const ticket = await nextTicket(tx)
    const note = await tx.serviceNote.create({
      data: {
        ...ticket,
        ...client,
        receivedById: data.receivedById,
        deposit: data.deposit ? data.deposit : null,
        depositAt: data.deposit ? new Date() : null,
        lettered: items.length > 1
      }
    })
    await createItems(tx, note.id, items, [], 0)
    await refreshNote(tx, note.id)
    return note.id
  })

  const note = await findLiveNote(noteId)
  // El aviso solo se anota en la cola: se manda en segundo plano y no hace esperar
  if (data.sendWhatsApp) await sendNotice(note, 'received', note.items)
  res.status(201).json(await loadDetail(noteId))
}

/* ------------------------------------------------------------------ */
/*  Editar la nota y sus aparatos                                      */
/* ------------------------------------------------------------------ */

const correctSchema = z.object(clientFields)

const contactSchema = z.object({ contactPhone: phone10, ...contactFields })

/** Cambiar a qué número se le avisa en esta nota (si es nuevo, se le agrega al cliente). */
export async function updateNoteContact(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(contactSchema, req.body)
  const note = await findLiveNote(id)
  await prisma.$transaction(async (tx) => {
    const contact = await noteContact(tx, note.client, data)
    await tx.serviceNote.update({
      where: { id },
      data: { contactPhone: contact.phone, contactCountry: contact.country }
    })
    await redirectPending(tx, id, contact.phone, contact.country)
    await audit(
      {
        action: 'update',
        entity: 'note',
        entityId: id,
        summary: `${note.ticketNumber}: se avisa al ${contact.phone}`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.json(await loadDetail(id))
}

/**
 * "Corregir cliente o quién recibió": la nota se hizo con el cliente equivocado. Solo cambia esta
 * nota; la ficha de antes se queda como estaba.
 */
export async function correctNote(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(correctSchema, req.body)
  if (!data.clientId && !data.newClient) throw badRequest('Falta el cliente')
  const note = await findLiveNote(id)
  await checkTechnician(data.receivedById)
  const leftEmpty = await prisma.$transaction(async (tx) => {
    const client = await clientOfNote(tx, data, deviceOf(req))
    const updated = await tx.serviceNote.update({
      where: { id },
      data: { ...client, receivedById: data.receivedById },
      include: { client: true, receivedBy: true }
    })
    const [before, after] = [nameOf(note), nameOf(updated)]
    await redirectPending(tx, id, client.contactPhone, client.contactCountry, [before, after])
    const changed = [
      before !== after || note.clientId !== updated.clientId ? `de ${before} a ${after}` : '',
      note.receivedById !== updated.receivedById
        ? `recibió ${updated.receivedBy?.name ?? 'nadie'}`
        : ''
    ].filter(Boolean)
    await audit(
      {
        action: 'update',
        entity: 'note',
        entityId: id,
        summary: `${note.ticketNumber}: se corrigió ${changed.join('; ') || 'el número'}`,
        device: deviceOf(req)
      },
      tx
    )
    // Quizá se registró por error junto con la nota: la pantalla ofrece borrarlo
    if (updated.clientId === note.clientId) return null
    const others = await tx.serviceNote.count({ where: { clientId: note.clientId, ...LIVE } })
    return others === 0 ? { id: note.client.id, name: note.client.name } : null
  })
  res.json({ note: await loadDetail(id), leftEmpty })
}

/** Estados que se ponen editando. "Listo" y "Entregado" tienen sus propios botones. */
const EDITABLE_STATUSES = ['pending', 'unrepairable', 'cancelled'] as const

const updateItemSchema = z.object({
  deviceType: optionalText(120).optional(),
  brand: requiredText('Falta la marca', 120).optional(),
  model: optionalText(120).optional(),
  serialNumber: optionalText(120).optional(),
  defect: requiredText('Falta la falla', 500).optional(),
  notes: optionalText(2000).optional(),
  estimatedCost: optionalMoney.optional(),
  finalCost: optionalMoney.optional(),
  status: z
    .enum(['pending', 'completed', 'delivered', 'unrepairable', 'cancelled'], {
      errorMap: () => ({ message: 'Estado inválido' })
    })
    .optional(),
  workDone: optionalText(5000).optional(),
  repairedById: optionalText(60).optional(),
  accessories: accessoriesText.optional(),
  /** Con status = unrepairable: el cliente no quiso la reparación */
  declined: z.boolean().optional(),
  /** Con status = unrepairable: avisarle que pase por él */
  sendWhatsApp: z.boolean().default(false),
  /** Con status = cancelled: ya se le regresó el anticipo */
  depositReturned: z.boolean().default(false)
})

const STATUS_LABEL: Record<string, string> = {
  pending: 'En taller',
  completed: 'Listo para entregar',
  delivered: 'Entregado',
  unrepairable: 'No tiene arreglo',
  cancelled: 'Cancelado',
  abandoned: 'Se quedó en el taller'
}

export async function updateItem(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const { sendWhatsApp, declined, depositReturned, ...data } = parse(updateItemSchema, req.body)
  const note = await findLiveNote(noteId)
  const item = findItem(note, String(req.params.itemId))

  const statusChange = data.status && data.status !== item.status ? data.status : null
  if (statusChange) {
    if (statusChange === 'completed')
      throw badRequest('Para marcarlo como listo usa el botón "Marcar como listo"')
    if (statusChange === 'delivered') throw badRequest('Para entregarlo usa el botón "Entregar"')
    if (!(EDITABLE_STATUSES as readonly string[]).includes(statusChange))
      throw badRequest('Estado inválido')
    if (item.status === 'delivered' || (item.status === 'unrepairable' && item.deliveredAt))
      throw badRequest('Ese aparato ya se le regresó al cliente')
  }
  await checkTechnician(data.repairedById)
  const giveBack = statusChange === 'cancelled' && depositReturned && hasDeposit(note)
  if (giveBack && !nothingLeft(note, item.id))
    throw badRequest('Todavía hay otros aparatos: el anticipo se descuenta al entregarlos')
  const notify = statusChange === 'unrepairable' && sendWhatsApp && !!contactOf(note).phone

  const before = await prisma.$transaction(async (tx) => {
    if (statusChange) await cancelNotices(tx, [item])
    const was = await readItems(tx, [item.id])
    let deviceType = data.deviceType
    if (data.deviceType !== undefined || data.brand || data.defect) {
      deviceType =
        (await ensureCatalogEntries(
          tx,
          data.deviceType !== undefined ? data.deviceType : item.deviceType,
          data.brand ?? item.brand,
          data.defect ?? item.defect
        )) ?? (data.deviceType !== undefined ? data.deviceType : undefined)
    }
    await tx.noteItem.update({
      where: { id: item.id },
      data: {
        ...data,
        deviceType,
        declined: statusChange ? statusChange === 'unrepairable' && !!declined : undefined,
        // Con otro estado, lo que se le avisó antes ya no vale
        notifiedAt: statusChange ? (notify ? new Date() : null) : undefined,
        noticeMessageId: statusChange ? null : undefined,
        remindedAt: statusChange === 'pending' ? null : undefined,
        reminderCount: statusChange === 'pending' ? 0 : undefined,
        abandonedAt: statusChange === 'pending' ? null : undefined,
        // "No tiene arreglo" también cierra la revisión; al volver al taller se borra
        readyAt:
          statusChange === 'unrepairable'
            ? new Date()
            : statusChange === 'pending'
              ? null
              : undefined
      }
    })
    await refreshNote(tx, noteId)
    if (statusChange) {
      await audit(
        {
          action: 'status',
          entity: 'note',
          entityId: noteId,
          summary: `${codeOf(note, item)}: ${STATUS_LABEL[item.status] ?? item.status} → ${statusChange === 'unrepairable' && declined ? 'El cliente no quiso' : STATUS_LABEL[statusChange]}`,
          device: deviceOf(req)
        },
        tx
      )
    }
    if (giveBack) await returnDeposit(tx, note, deviceOf(req))
    return was
  })
  if (notify) {
    const fresh = await findLiveNote(noteId)
    const changed = findItem(fresh, item.id)
    await sendNotice(fresh, noticeKindOf(changed), [changed])
  }
  const undoId =
    statusChange === 'unrepairable'
      ? await rememberItemUndo(
          before,
          codeOf(note, item),
          declined ? 'no quiso' : 'no tiene arreglo'
        )
      : undefined
  res.json({ ...(await loadDetail(noteId)), undoId })
}

/** Quitar un aparato (solo si no se ha entregado y no es el único). Va a la Papelera. */
export async function removeItem(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const note = await findLiveNote(noteId)
  const item = findItem(note, String(req.params.itemId))
  if (note.items.length === 1)
    throw badRequest('Es el único aparato de la nota: para quitarlo, manda la nota a la Papelera')
  if (item.deliveredAt || item.status === 'delivered')
    throw badRequest('Ese aparato ya se entregó; no se puede quitar')

  await prisma.$transaction(async (tx) => {
    await cancelNotices(tx, [item])
    await saveRemoved(tx, item.id, deviceOf(req))
    await refreshNote(tx, noteId)
    await audit(
      {
        action: 'item-remove',
        entity: 'note',
        entityId: noteId,
        summary: `${codeOf(note, item)}: se quitó ${deviceLabel(item) || 'el aparato'}`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.json(await loadDetail(noteId))
}

/* ------------------------------------------------------------------ */
/*  Marcar como listo y avisar                                         */
/* ------------------------------------------------------------------ */

const readySchema = z.object({
  workNotes: optionalText(2000),
  finalCost: optionalMoney,
  repairedById: optionalText(60),
  sendWhatsApp: z.boolean().default(false)
})

/** Un aparato queda listo: trabajo realizado, costo final y quién lo reparó. */
export async function markItemReady(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const data = parse(readySchema, req.body)
  const note = await findLiveNote(noteId)
  const item = findItem(note, String(req.params.itemId))
  if (item.status !== 'pending' && item.status !== 'unrepairable')
    throw badRequest(
      item.status === 'completed'
        ? 'Ese aparato ya está listo'
        : 'Ese aparato ya no está en reparación'
    )
  if (item.deliveredAt) throw badRequest('Ese aparato ya se le regresó al cliente')
  await checkTechnician(data.repairedById)

  const before = await prisma.$transaction(async (tx) => {
    await cancelNotices(tx, [item])
    const was = await readItems(tx, [item.id])
    await tx.noteItem.update({
      where: { id: item.id },
      data: {
        status: 'completed',
        declined: false,
        readyAt: new Date(),
        workDone: appendWork(item.workDone, data.workNotes),
        finalCost: data.finalCost ?? undefined,
        repairedById: data.repairedById ?? undefined,
        // Si ya se le había dicho que no tenía arreglo, eso ya no vale
        notifiedAt: data.sendWhatsApp && contactOf(note).phone ? new Date() : null,
        noticeMessageId: null
      }
    })
    await refreshNote(tx, noteId)
    await audit(
      {
        action: 'ready',
        entity: 'note',
        entityId: noteId,
        summary: `${codeOf(note, item)}: listo para entregar`,
        device: deviceOf(req)
      },
      tx
    )
    return was
  })

  if (data.sendWhatsApp) {
    const fresh = await findLiveNote(noteId)
    await sendNotice(fresh, 'ready', [findItem(fresh, item.id)])
  }
  const undoId = await rememberItemUndo(before, codeOf(note, item), 'listo')
  res.json({ ...(await loadDetail(noteId)), undoId })
}

/* ------------------------------------------------------------------ */
/*  Entregar y garantía                                                */
/* ------------------------------------------------------------------ */

const deliverSchema = z.object({
  /** Aparatos que se lleva el cliente. Por defecto, todos los que están listos. */
  itemIds: z.array(z.string()).optional(),
  warrantyDays: z.coerce
    .number({ invalid_type_error: 'Los días de garantía deben ser un número' })
    .int()
    .min(0, 'Los días de garantía no pueden ser negativos')
    .max(730, 'Máximo 730 días de garantía')
    .optional(),
  /** Costo final (solo cuando se entrega un aparato; versiones de antes de la 1.0.3) */
  finalCost: optionalMoney,
  /**
   * Lo que se cobró de cada aparato: { [id]: precio }. null = se entrega sin precio
   * (por ejemplo, sin arreglo y sin cobrar la revisión). Los que no vienen se quedan como estaban.
   */
  finalCosts: z.record(z.string(), optionalMoney).optional(),
  workNotes: optionalText(2000),
  sendWhatsApp: z.boolean().default(true)
})

export async function deliverNote(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const data = parse(deliverSchema, req.body)
  const note = await findLiveNote(noteId)

  let items: Item[]
  if (data.itemIds && data.itemIds.length > 0) {
    items = [...new Set(data.itemIds)].map((id) => findItem(note, id))
  } else {
    const deliverable = note.items.filter(isItemDeliverable)
    const waiting = deliverable.filter(isItemWaitingPickup)
    if (waiting.length > 0) items = waiting
    else if (deliverable.length === 1) items = deliverable
    else if (deliverable.length === 0)
      throw badRequest(
        note.items.length === 1 ? 'Esta nota ya fue entregada' : 'Ya se entregaron todos'
      )
    else throw badRequest('Elige qué aparatos se lleva el cliente')
  }
  const closed = items.find((i) => isItemClosed(i))
  if (closed)
    throw badRequest(
      note.items.length === 1
        ? closed.status === 'cancelled'
          ? 'Esta nota está cancelada'
          : 'Esta nota ya fue entregada'
        : `${codeOf(note, closed)} ya ${closed.status === 'cancelled' ? 'está cancelado' : 'se entregó'}`
    )
  if (data.finalCost !== null && items.length > 1)
    throw badRequest('El costo final se pone en cada aparato al marcarlo como listo')
  /** Precio que queda: el que se escribió al entregar, o el que ya tenía */
  const priceOf = (item: Item): number | null => {
    if (data.finalCosts && item.id in data.finalCosts) return data.finalCosts[item.id] ?? null
    if (data.finalCost !== null) return data.finalCost
    if (item.finalCost !== null) return Number(item.finalCost)
    // Lo que no tuvo arreglo se cobra la revisión (cambia según lo que se revisó)
    return item.status === 'unrepairable' && item.estimatedCost !== null
      ? Number(item.estimatedCost)
      : null
  }

  const settings = await getSettings()
  const days = data.warrantyDays ?? settings.warrantyDays
  const now = new Date()
  const endDate = new Date(now)
  endDate.setDate(endDate.getDate() + days)

  // El anticipo se descuenta en la primera entrega (una sola vez)
  const depositApplied = note.deposit && !note.depositUsedAt ? Number(note.deposit) : 0

  // Garantías y entrega se guardan juntas: o queda todo, o nada
  const delivered = await prisma.$transaction(async (tx) => {
    // "Ya está listo" no debe llegarle después de llevárselo
    await cancelNotices(tx, items)
    const out: Array<{ itemId: string; code: string; warranty: unknown; price: number | null }> = []
    for (const item of items) {
      const repaired = item.status !== 'unrepairable'
      let warranty: unknown = null
      if (repaired) {
        warranty = await tx.warranty.upsert({
          where: { noteItemId: item.id },
          update: { startDate: now, endDate, isActive: true },
          create: { noteItemId: item.id, startDate: now, endDate }
        })
      }
      const price = priceOf(item)
      await tx.noteItem.update({
        where: { id: item.id },
        data: {
          status: repaired ? 'delivered' : 'unrepairable',
          deliveredAt: now,
          finalCost: price,
          workDone: appendWork(item.workDone, data.workNotes)
        }
      })
      out.push({ itemId: item.id, code: codeOf(note, item), warranty, price })
    }
    if (depositApplied) {
      await tx.serviceNote.update({ where: { id: noteId }, data: { depositUsedAt: now } })
    }
    await refreshNote(tx, noteId)
    await audit(
      {
        action: 'deliver',
        entity: 'note',
        entityId: noteId,
        // Con lo que se cobró de cada uno, para que el historial sirva de corte
        summary: `Entregó ${out
          .map((o) => `${o.code} (${o.price === null ? 'sin precio' : money(o.price)})`)
          .join(
            ', '
          )}${depositApplied ? `, menos anticipo de ${money(depositApplied)}` : ''} · ${days} días de garantía`,
        device: deviceOf(req)
      },
      tx
    )
    return out
  })

  const fresh = await findLiveNote(noteId)
  if (data.sendWhatsApp) {
    await sendNotice(
      fresh,
      'delivered',
      items.map((i) => findItem(fresh, i.id)),
      settings
    )
  }
  res.json({
    noteId,
    status: fresh.status,
    delivered,
    depositApplied,
    // Compatibilidad: con un solo aparato, su garantía
    warranty: delivered.length === 1 ? delivered[0].warranty : undefined
  })
}

const warrantySchema = z.object({
  itemId: optionalText(60),
  defect: requiredText('Escribe el motivo de la garantía', 500),
  notes: optionalText(2000),
  /** Lo que dejó esta vez con el aparato */
  accessories: accessoriesText,
  receivedById: optionalText(60),
  /** Mandarle el aviso de recibido */
  sendWhatsApp: z.boolean().default(false)
})

/** Reingreso por garantía de un aparato entregado: nota nueva con ese aparato. */
export async function createWarrantyNote(req: Request, res: Response): Promise<void> {
  const data = parse(warrantySchema, req.body)
  const original = await findLiveNote(String(req.params.id))
  let item: Item
  if (data.itemId) item = findItem(original, data.itemId)
  else if (original.items.length === 1) item = original.items[0]
  else throw badRequest('Elige de qué aparato es la garantía')
  if (item.status !== 'delivered') throw badRequest('Ese aparato no ha sido entregado')
  await checkTechnician(data.receivedById)

  const newId = await prisma.$transaction(async (tx) => {
    // Vale la garantía de su última entrega, aunque se abra desde una nota anterior
    const chain = await warrantyChain(tx, item.id)
    const root = chain[0]
    const open = inShopNow(chain)
    if (open) throw badRequest(`Ya está en el taller por garantía: ${chainCode(open)}`)
    const last = lastDelivery(chain)
    if (!last?.warranty?.isActive || last.warranty.endDate < new Date())
      throw badRequest('La garantía de ese aparato ya no está activa')

    const rootCode = chainCode(root)
    const originalRef = `Garantía del ticket ${rootCode}`
    const ticket = await nextTicket(tx)
    const note = await tx.serviceNote.create({
      data: {
        ...ticket,
        clientId: original.clientId,
        // A nombre de quien se hizo la nota, aunque esté en la ficha de otra persona
        clientName: original.clientName,
        receivedById: data.receivedById,
        originalNoteId: root.noteId,
        // Se avisa al mismo número que en la nota de donde viene la garantía
        contactPhone: original.contactPhone,
        contactCountry: original.contactCountry
      }
    })
    await tx.noteItem.create({
      data: {
        noteId: note.id,
        letter: 'A',
        deviceType: last.deviceType,
        brand: last.brand,
        model: last.model,
        serialNumber: last.serialNumber,
        defect: data.defect,
        notes: data.notes ? `${data.notes}\n${originalRef}` : originalRef,
        accessories: data.accessories,
        rework: true,
        originalItemId: root.id,
        estimatedCost: 0
      }
    })
    await refreshNote(tx, note.id)
    await audit(
      {
        action: 'warranty',
        entity: 'note',
        entityId: note.id,
        summary: `${ticket.ticketNumber}: garantía de ${rootCode}`,
        device: deviceOf(req)
      },
      tx
    )
    return note.id
  })
  if (data.sendWhatsApp) {
    const note = await findLiveNote(newId)
    await sendNotice(note, 'received', note.items)
  }
  res.status(201).json(await loadDetail(newId))
}

/* ------------------------------------------------------------------ */
/*  Borrar                                                             */
/* ------------------------------------------------------------------ */

export async function deleteNote(req: Request, res: Response): Promise<void> {
  const note = await findLiveNote(String(req.params.id))
  const device = deviceOf(req)
  await prisma.$transaction(async (tx) => {
    await tx.serviceNote.update({
      where: { id: note.id },
      data: { deletedAt: new Date(), deletedBy: device }
    })
    await audit(
      {
        action: 'delete',
        entity: 'note',
        entityId: note.id,
        summary: `${note.ticketNumber} (${nameOf(note)}, ${joinSpanish(note.items.map((i) => deviceLabel(i) || 'aparato'))})`,
        device
      },
      tx
    )
  })
  res.json({ deleted: true })
}

/* ------------------------------------------------------------------ */
/*  Anticipo                                                           */
/* ------------------------------------------------------------------ */

const depositSchema = z.object({ deposit: optionalMoney })

/** Poner, cambiar o quitar el anticipo (mientras no se haya descontado en una entrega). */
export async function updateDeposit(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const { deposit } = parse(depositSchema, req.body)
  const note = await findLiveNote(id)
  if (note.depositUsedAt && !note.depositReturned)
    throw badRequest('El anticipo ya se descontó al entregar')
  const amount = deposit ? deposit : null
  await prisma.$transaction(async (tx) => {
    await tx.serviceNote.update({
      where: { id },
      data: {
        deposit: amount,
        // Si ya se le había regresado, este es otro: cuenta desde hoy
        depositAt: amount ? (!note.depositReturned && note.depositAt) || new Date() : null,
        depositUsedAt: null,
        depositReturned: false
      }
    })
    await audit(
      {
        action: 'update',
        entity: 'note',
        entityId: id,
        summary: amount
          ? `${note.ticketNumber}: anticipo de ${money(amount)}`
          : `${note.ticketNumber}: se quitó el anticipo`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.json(await loadDetail(id))
}

/* ------------------------------------------------------------------ */
/*  No lo recogieron: se queda en el taller                            */
/* ------------------------------------------------------------------ */

const keepSchema = z.object({
  /** "No vino", "No contesta", "Lo dejó"… (opcional) */
  reason: optionalText(200),
  /** Pasarlo a Mis productos como "En partes" (de ahí se puede regresar a la venta) */
  toProducts: z.boolean().default(true)
})

/**
 * El cliente no vino, no contesta o lo dejó: el aparato sale de los pendientes. Casi
 * siempre es porque no servía, así que entra a Mis productos "En partes"; si sí sirve,
 * ahí mismo se regresa a la venta.
 */
export async function keepInShop(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const data = parse(keepSchema, req.body)
  const note = await findLiveNote(noteId)
  const item = findItem(note, String(req.params.itemId))
  if (isItemClosed(item))
    throw badRequest(
      item.status === 'abandoned'
        ? 'Ese aparato ya se quedó en el taller'
        : 'Ese aparato ya no está pendiente'
    )
  const why = data.reason ? ` (${data.reason})` : ''

  const productId = await prisma.$transaction(async (tx) => {
    await cancelNotices(tx, [item])
    const created = await keepItem(tx, note, item, data)
    await refreshNote(tx, noteId)
    await audit(
      {
        action: 'keep',
        entity: 'note',
        entityId: noteId,
        summary: `${codeOf(note, item)}: se quedó en el taller${why}${created ? ', pasó a Mis productos (En partes)' : ''}`,
        device: deviceOf(req)
      },
      tx
    )
    return created
  })
  res.json({ productId, note: await loadDetail(noteId) })
}
