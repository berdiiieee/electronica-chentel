import { Request, Response } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import prisma, { type Tx } from '../lib/prisma'
import { badRequest, notFound } from '../lib/errors'
import { normalizeText, onlyDigits } from '../lib/text'
import {
  parse,
  optionalText,
  requiredText,
  optionalMoney,
  phone10,
  phoneCountry
} from '../lib/validate'
import {
  isItemClosed,
  isItemDeliverable,
  isItemWaitingPickup,
  itemCode,
  nextLetter,
  noteSearchText,
  oldInShopCutoff,
  summarizeNoteStatus
} from '../lib/note-status'
import { deviceOf } from '../middleware/auth'
import { nextTicket } from '../services/ticket'
import { ensureCatalogEntries } from '../services/catalog'
import { getSettings, renderTemplate, type AppSettings } from '../services/settings'
import { messageQueue } from '../services/message-queue'
import { audit } from '../services/audit'
import { ensureClientPhone, type PhoneCountry } from '../services/client-phones'

const LIVE = { deletedAt: null }
const MAX_ITEMS = 10

const technicianSelect = { select: { id: true, name: true } } as const

const listInclude = {
  client: { select: { id: true, name: true, phone: true, phoneCountry: true } },
  receivedBy: technicianSelect,
  items: {
    orderBy: [{ position: 'asc' }, { letter: 'asc' }],
    include: { repairedBy: technicianSelect, warranty: true }
  }
} satisfies Prisma.ServiceNoteInclude

const detailInclude = {
  client: {
    include: {
      phones: {
        orderBy: { createdAt: 'asc' },
        select: { id: true, phone: true, phoneCountry: true }
      }
    }
  },
  receivedBy: technicianSelect,
  items: {
    orderBy: [{ position: 'asc' }, { letter: 'asc' }],
    include: {
      repairedBy: technicianSelect,
      warranty: true,
      originalItem: {
        select: {
          id: true,
          letter: true,
          note: { select: { id: true, ticketNumber: true, _count: { select: { items: true } } } }
        }
      },
      warrantyItems: {
        where: { note: LIVE },
        select: {
          id: true,
          letter: true,
          status: true,
          defect: true,
          note: { select: { id: true, ticketNumber: true, createdAt: true } }
        }
      }
    }
  },
  originalNote: { select: { id: true, ticketNumber: true, status: true, createdAt: true } },
  warrantyNotes: {
    where: LIVE,
    select: { id: true, ticketNumber: true, status: true, createdAt: true },
    orderBy: { createdAt: 'desc' }
  },
  whatsappMessages: { orderBy: { createdAt: 'desc' } }
} satisfies Prisma.ServiceNoteInclude

type NoteWithItems = Prisma.ServiceNoteGetPayload<{
  include: { client: true; items: { include: { warranty: true } } }
}>
type Item = NoteWithItems['items'][number]

/* ------------------------------------------------------------------ */
/*  Ayudantes                                                          */
/* ------------------------------------------------------------------ */

function deviceLabel(item: {
  deviceType?: string | null
  brand?: string | null
  model?: string | null
}): string {
  return [item.deviceType, item.brand, item.model].filter((v) => v && v.trim()).join(' ')
}

function money(value: Prisma.Decimal | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return Number(value).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}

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

/** Última anotación del trabajo realizado, sin la fecha. */
function lastWork(workDone: string | null): string | null {
  if (!workDone) return null
  const last = workDone.trim().split('\n').pop() ?? ''
  return last.replace(/^\[[^\]]*\]\s*/, '').trim() || null
}

/** Une nombres como se dice en español: "A", "A y B", "A, B y C". */
function joinSpanish(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`
}

async function findLiveNote(id: string, tx: Tx = prisma): Promise<NoteWithItems> {
  const note = await tx.serviceNote.findFirst({
    where: { id, ...LIVE },
    include: {
      client: true,
      items: { orderBy: [{ position: 'asc' }, { letter: 'asc' }], include: { warranty: true } }
    }
  })
  if (!note) throw notFound('Nota no encontrada')
  return note
}

function findItem(note: NoteWithItems, itemId: string): Item {
  const item = note.items.find((i) => i.id === itemId)
  if (!item) throw notFound('Ese aparato no está en la nota')
  return item
}

function codeOf(
  note: { ticketNumber: string; items: unknown[] },
  item: { letter: string }
): string {
  return itemCode(note.ticketNumber, item.letter, note.items.length)
}

/**
 * Recalcula lo que la nota resume de sus aparatos (estado, fecha de entrega y
 * texto de búsqueda). Va dentro de la misma transacción que el cambio.
 */
async function refreshNote(tx: Tx, noteId: string): Promise<void> {
  const note = await tx.serviceNote.findUniqueOrThrow({
    where: { id: noteId },
    include: { items: { orderBy: [{ position: 'asc' }, { letter: 'asc' }] } }
  })
  const status = summarizeNoteStatus(note.items)
  const lastDelivered = note.items
    .map((i) => i.deliveredAt)
    .filter((d): d is Date => !!d)
    .sort((a, b) => b.getTime() - a.getTime())[0]
  await tx.serviceNote.update({
    where: { id: noteId },
    data: {
      status,
      deliveredAt: status === 'delivered' ? (lastDelivered ?? new Date()) : null,
      searchText: noteSearchText(note.ticketNumber, note.items)
    }
  })
}

async function loadDetail(id: string): Promise<unknown> {
  const note = await prisma.serviceNote.findFirst({
    where: { id, ...LIVE },
    include: detailInclude
  })
  if (!note) throw notFound('Nota no encontrada')
  return note
}

async function checkTechnician(id: string | null | undefined): Promise<void> {
  if (!id) return
  const tech = await prisma.technician.findUnique({ where: { id } })
  if (!tech) throw badRequest('El técnico seleccionado no existe')
}

/**
 * Variables de las plantillas de WhatsApp para uno o varios aparatos.
 * Con un aparato: {aparato} = "Celular Apple", {falla} = "batería".
 * Con varios: {aparato} = "Celular Apple y Laptop HP", y {aparatos} trae la
 * lista con la falla de cada uno.
 */
function itemVars(
  note: { ticketNumber: string; items: { id: string; status: string; letter: string }[] },
  items: Item[]
): Record<string, string | null> {
  const total = note.items.length
  const labels = items.map((i) => deviceLabel(i) || 'Aparato')
  const single = items.length === 1
  const aparatos = single
    ? `APARATO: ${labels[0]}\nFALLA: ${items[0].defect}`
    : items
        .map((it, idx) => `APARATO ${codeOf(note, it)}: ${labels[idx]}\nFALLA: ${it.defect}`)
        .join('\n')
  const costs = items.map((i) => i.finalCost ?? i.estimatedCost)
  const known = costs.filter((c): c is Prisma.Decimal => c !== null && c !== undefined)
  const work = items
    .map((it, idx) => {
      const w = lastWork(it.workDone)
      return w ? (single ? w : `${labels[idx]}: ${w}`) : null
    })
    .filter(Boolean)
  // Un bloque por aparato: APARATO / FALLA / TRABAJO / COSTO (para el aviso de "listo")
  const listos = items
    .map((it, idx) =>
      [
        single ? `APARATO: ${labels[idx]}` : `APARATO ${codeOf(note, it)}: ${labels[idx]}`,
        `FALLA: ${it.defect}`,
        lastWork(it.workDone) && `TRABAJO: ${lastWork(it.workDone)}`,
        costs[idx] !== null && costs[idx] !== undefined && `COSTO: ${money(costs[idx])}`
      ]
        .filter(Boolean)
        .join('\n')
    )
    .join('\n\n')
  const sum = known.length ? money(known.reduce((acc, c) => acc + Number(c), 0)) : null
  // Al entregar: con un solo aparato en la nota, "Tu … fue entregado."; si se llevan
  // todos juntos, una sola línea; si solo algunos, un renglón por aparato entregado.
  const ids = new Set(items.map((i) => i.id))
  const active = note.items.filter((i) => i.status !== 'cancelled')
  const all = active.length > 1 && active.every((i) => ids.has(i.id))
  let entregados: string
  if (total === 1) entregados = `Tu ${labels[0]} fue entregado.`
  else if (all) entregados = `Se entregaron tus ${active.length} equipos.`
  else
    entregados = [
      single ? 'Se entregó:' : 'Se entregaron:',
      ...items.map((it, idx) => `APARATO ${codeOf(note, it)}: ${labels[idx]}`)
    ].join('\n')
  return {
    entregados,
    folio: single ? itemCode(note.ticketNumber, items[0].letter, total) : note.ticketNumber,
    listos,
    // El total solo tiene sentido con varios aparatos (con uno ya va en su COSTO)
    total: single ? null : sum,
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
    costo: sum
  }
}

/** Número al que se le avisa en esta nota: el que se eligió, o el principal del cliente. */
function contactOf(note: NoteWithItems): { phone: string | null; country: string } {
  return {
    phone: note.contactPhone || note.client.phone || null,
    country: note.contactPhone
      ? (note.contactCountry ?? note.client.phoneCountry)
      : note.client.phoneCountry
  }
}

async function enqueueMessage(
  note: NoteWithItems,
  template: keyof Pick<AppSettings, 'templateReceived' | 'templateReady' | 'templateDelivered'>,
  items: Item[],
  settings?: AppSettings
): Promise<string | null> {
  const contact = contactOf(note)
  if (!contact.phone || items.length === 0) return null
  const s = settings ?? (await getSettings())
  return messageQueue.enqueue({
    to: contact.phone,
    phoneCountry: contact.country,
    serviceNoteId: note.id,
    withLogo: template === 'templateReceived',
    message: renderTemplate(s[template], {
      ...itemVars(note, items),
      nombre: note.client.name,
      horario: s.businessHours,
      taller: s.businessName
    })
  })
}

/* ------------------------------------------------------------------ */
/*  Lista y detalle                                                    */
/* ------------------------------------------------------------------ */

const SUMMARY_STATUSES = ['pending', 'completed', 'delivered', 'cancelled'] as const
/** Las que siguen en el taller (en reparación o esperando al cliente) */
const IN_SHOP = ['pending', 'completed']

const listQuery = z.object({
  status: z.enum(SUMMARY_STATUSES).optional(),
  /**
   * old: sin entregar y recibidas hace más de 90 días (pestaña "+90 días");
   * recent: recibidas en los últimos 90 días (En taller y Listos, sin lo viejo).
   */
  age: z.enum(['recent', 'old']).optional(),
  deviceType: z.string().trim().optional(),
  clientId: z.string().trim().optional(),
  q: z.string().trim().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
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
  if (query.q) {
    const key = normalizeText(query.q)
    const digits = onlyDigits(query.q)
    const or: Prisma.ServiceNoteWhereInput[] = [
      { searchText: { contains: key } },
      { client: { searchText: { contains: key } } }
    ]
    // "1012-B" o "ID-1012b" es el código de un aparato, no un pedazo de teléfono
    const looksLikeCode = /^(id[-\s]?)?\d+[-\s]?[a-z]$/i.test(query.q)
    if (digits.length >= 3 && !looksLikeCode) {
      or.push({ client: { phone: { contains: digits } } })
      or.push({ contactPhone: { contains: digits } })
      or.push({ client: { phones: { some: { phone: { contains: digits } } } } })
    }
    and.push({ OR: or })
  }
  if (query.from || query.to) {
    const date: Prisma.DateTimeFilter = {}
    if (query.from) date.gte = new Date(query.from)
    if (query.to) date.lte = new Date(query.to)
    and.push({ date })
  }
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
 * las de más de 90 días: esas van en `old` (pestaña "+90 días").
 */
export async function countNotes(_req: Request, res: Response): Promise<void> {
  const [groups, oldGroups] = await Promise.all([
    prisma.serviceNote.groupBy({ by: ['status'], where: LIVE, _count: { _all: true } }),
    prisma.serviceNote.groupBy({
      by: ['status'],
      where: { ...LIVE, status: { in: IN_SHOP }, date: { lt: oldInShopCutoff() } },
      _count: { _all: true }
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
  res.json({ ...counts, old, total })
}

export async function getNote(req: Request, res: Response): Promise<void> {
  res.json(await loadDetail(String(req.params.id)))
}

/* ------------------------------------------------------------------ */
/*  Crear                                                              */
/* ------------------------------------------------------------------ */

const itemSchema = z.object({
  deviceType: optionalText(120),
  brand: requiredText('Falta la marca', 120),
  model: optionalText(120),
  serialNumber: optionalText(120),
  defect: requiredText('Falta la falla', 500),
  notes: optionalText(2000),
  estimatedCost: optionalMoney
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

const createSchema = z.object({
  clientId: requiredText('Falta el cliente'),
  items: z.unknown(),
  receivedById: optionalText(60),
  sendWhatsApp: z.boolean().default(true),
  /** Número al que se avisa (uno del cliente, o uno nuevo que se le agrega) */
  contactPhone: phone10.optional(),
  contactCountry: phoneCountry.optional()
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
        estimatedCost: it.estimatedCost
      }
    })
  }
}

/**
 * El número de aviso de una nota: el elegido (si es nuevo, se le agrega al
 * cliente; si es de otro cliente, error) o el principal.
 */
async function resolveContact(
  tx: Tx,
  client: { id: string; phone: string; phoneCountry: string },
  phone: string | undefined,
  country: PhoneCountry | undefined
): Promise<{ phone: string; country: string }> {
  if (!phone || phone === client.phone) return { phone: client.phone, country: client.phoneCountry }
  await ensureClientPhone(tx, client, phone, country ?? 'mx')
  const saved = await tx.clientPhone.findUnique({ where: { phone } })
  return { phone, country: saved?.phoneCountry ?? country ?? 'mx' }
}

export async function createNote(req: Request, res: Response): Promise<void> {
  const data = parse(createSchema, req.body)
  const items = parseItems(data.items)

  const client = await prisma.client.findFirst({ where: { id: data.clientId, ...LIVE } })
  if (!client) throw notFound('Cliente no encontrado')
  await checkTechnician(data.receivedById)

  // Todo o nada: catálogo, folio, nota y aparatos se guardan juntos
  const noteId = await prisma.$transaction(async (tx) => {
    const contact = await resolveContact(tx, client, data.contactPhone, data.contactCountry)
    const ticket = await nextTicket(tx)
    const note = await tx.serviceNote.create({
      data: {
        ...ticket,
        clientId: client.id,
        receivedById: data.receivedById,
        contactPhone: contact.phone,
        contactCountry: contact.country
      }
    })
    await createItems(tx, note.id, items, [], 0)
    await refreshNote(tx, note.id)
    return note.id
  })

  const note = await findLiveNote(noteId)
  // Responder de inmediato; el aviso queda en la cola y se manda en segundo plano
  res.status(201).json(await loadDetail(noteId))

  if (data.sendWhatsApp) await enqueueMessage(note, 'templateReceived', note.items)
}

/* ------------------------------------------------------------------ */
/*  Editar la nota y sus aparatos                                      */
/* ------------------------------------------------------------------ */

const updateNoteSchema = z.object({
  receivedById: optionalText(60).optional()
})

const contactSchema = z.object({ contactPhone: phone10, contactCountry: phoneCountry.optional() })

/** Cambiar a qué número se le avisa en esta nota (si es nuevo, se le agrega al cliente). */
export async function updateNoteContact(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(contactSchema, req.body)
  const note = await findLiveNote(id)
  await prisma.$transaction(async (tx) => {
    const contact = await resolveContact(tx, note.client, data.contactPhone, data.contactCountry)
    await tx.serviceNote.update({
      where: { id },
      data: { contactPhone: contact.phone, contactCountry: contact.country }
    })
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

/** Datos de la nota completa (por ahora, quién la recibió). */
export async function updateNote(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(updateNoteSchema, req.body)
  await findLiveNote(id)
  await checkTechnician(data.receivedById)
  await prisma.serviceNote.update({ where: { id }, data })
  res.json(await loadDetail(id))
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
  repairedById: optionalText(60).optional()
})

const STATUS_LABEL: Record<string, string> = {
  pending: 'En taller',
  completed: 'Listo para entregar',
  delivered: 'Entregado',
  unrepairable: 'No tiene arreglo',
  cancelled: 'Cancelado'
}

export async function updateItem(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const data = parse(updateItemSchema, req.body)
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

  await prisma.$transaction(async (tx) => {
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
        // Si vuelve al taller, el aviso de "listo" ya no vale
        notifiedAt: statusChange === 'pending' ? null : undefined
      }
    })
    await refreshNote(tx, noteId)
    if (statusChange) {
      await audit(
        {
          action: 'status',
          entity: 'note',
          entityId: noteId,
          summary: `${codeOf(note, item)}: ${STATUS_LABEL[item.status] ?? item.status} → ${STATUS_LABEL[statusChange]}`,
          device: deviceOf(req)
        },
        tx
      )
    }
  })
  res.json(await loadDetail(noteId))
}

/** Quitar un aparato (solo si no se ha entregado y no es el único). */
export async function removeItem(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const note = await findLiveNote(noteId)
  const item = findItem(note, String(req.params.itemId))
  if (note.items.length === 1)
    throw badRequest('Es el único aparato de la nota: para quitarlo, manda la nota a la Papelera')
  if (item.deliveredAt || item.status === 'delivered')
    throw badRequest('Ese aparato ya se entregó; no se puede quitar')

  await prisma.$transaction(async (tx) => {
    await tx.noteItem.delete({ where: { id: item.id } })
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

  await prisma.$transaction(async (tx) => {
    await tx.noteItem.update({
      where: { id: item.id },
      data: {
        status: 'completed',
        workDone: appendWork(item.workDone, data.workNotes),
        finalCost: data.finalCost ?? undefined,
        repairedById: data.repairedById ?? undefined,
        notifiedAt: data.sendWhatsApp && contactOf(note).phone ? new Date() : undefined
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
  })

  res.json(await loadDetail(noteId))

  if (data.sendWhatsApp) {
    const fresh = await findLiveNote(noteId)
    await enqueueMessage(fresh, 'templateReady', [findItem(fresh, item.id)])
  }
}

const notifySchema = z.object({
  itemIds: z.array(z.string()).optional()
})

/**
 * Un solo WhatsApp de "listo" para los aparatos que se indiquen (por defecto,
 * los listos a los que todavía no se les avisa).
 */
export async function notifyClient(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const data = parse(notifySchema, req.body)
  const note = await findLiveNote(noteId)
  if (!contactOf(note).phone) throw badRequest('El cliente no tiene número de teléfono')

  const items = data.itemIds
    ? data.itemIds.map((id) => findItem(note, id))
    : note.items.filter((i) => i.status === 'completed' && !i.notifiedAt)
  if (items.length === 0) throw badRequest('No hay aparatos listos a los que falte avisar')
  const notReady = items.find((i) => i.status !== 'completed')
  if (notReady) throw badRequest(`${codeOf(note, notReady)} todavía no está listo`)

  await prisma.$transaction(async (tx) => {
    await tx.noteItem.updateMany({
      where: { id: { in: items.map((i) => i.id) } },
      data: { notifiedAt: new Date() }
    })
    await audit(
      {
        action: 'notify',
        entity: 'note',
        entityId: noteId,
        summary: `${items.map((i) => codeOf(note, i)).join(', ')}: aviso de listo`,
        device: deviceOf(req)
      },
      tx
    )
  })
  const messageId = await enqueueMessage(note, 'templateReady', items)
  res.json({ queued: !!messageId, messageId })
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
  /** Costo final (solo cuando se entrega un aparato) */
  finalCost: optionalMoney,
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

  const settings = await getSettings()
  const days = data.warrantyDays ?? settings.warrantyDays
  const now = new Date()
  const endDate = new Date(now)
  endDate.setDate(endDate.getDate() + days)

  // Garantías y entrega se guardan juntas: o queda todo, o nada
  const delivered = await prisma.$transaction(async (tx) => {
    const out: Array<{ itemId: string; code: string; warranty: unknown }> = []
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
      await tx.noteItem.update({
        where: { id: item.id },
        data: {
          status: repaired ? 'delivered' : 'unrepairable',
          deliveredAt: now,
          finalCost: data.finalCost ?? undefined,
          workDone: appendWork(item.workDone, data.workNotes)
        }
      })
      out.push({ itemId: item.id, code: codeOf(note, item), warranty })
    }
    await refreshNote(tx, noteId)
    await audit(
      {
        action: 'deliver',
        entity: 'note',
        entityId: noteId,
        summary: `Entregó ${out.map((o) => o.code).join(', ')} (${days} días de garantía)`,
        device: deviceOf(req)
      },
      tx
    )
    return out
  })

  const fresh = await findLiveNote(noteId)
  res.json({
    noteId,
    status: fresh.status,
    delivered,
    // Compatibilidad: con un solo aparato, su garantía
    warranty: delivered.length === 1 ? delivered[0].warranty : undefined
  })

  if (data.sendWhatsApp) {
    await enqueueMessage(
      fresh,
      'templateDelivered',
      items.map((i) => findItem(fresh, i.id)),
      settings
    )
  }
}

const warrantySchema = z.object({
  itemId: optionalText(60),
  defect: requiredText('Escribe el motivo de la garantía', 500),
  notes: optionalText(2000)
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

  // Subir por la cadena de reingresos hasta el aparato original
  let root = await prisma.noteItem.findUniqueOrThrow({
    where: { id: item.id },
    include: { warranty: true, note: { include: { _count: { select: { items: true } } } } }
  })
  const seen = new Set<string>([root.id])
  while (root.originalItemId && !seen.has(root.originalItemId)) {
    const parent = await prisma.noteItem.findUnique({
      where: { id: root.originalItemId },
      include: { warranty: true, note: { include: { _count: { select: { items: true } } } } }
    })
    if (!parent) break
    seen.add(parent.id)
    root = parent
  }

  if (!root.warranty?.isActive || root.warranty.endDate < new Date()) {
    throw badRequest('La garantía de ese aparato ya no está activa')
  }

  const rootCode = itemCode(root.note.ticketNumber, root.letter, root.note._count.items)
  const originalRef = `Garantía del ticket ${rootCode}`
  const newId = await prisma.$transaction(async (tx) => {
    const ticket = await nextTicket(tx)
    const note = await tx.serviceNote.create({
      data: {
        ...ticket,
        clientId: root.note.clientId,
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
        deviceType: root.deviceType,
        brand: root.brand,
        model: root.model,
        serialNumber: root.serialNumber,
        defect: data.defect,
        notes: data.notes ? `${data.notes}\n${originalRef}` : originalRef,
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
  res.status(201).json(await loadDetail(newId))
}

/* ------------------------------------------------------------------ */
/*  WhatsApp de recibido, reintentar y borrar                          */
/* ------------------------------------------------------------------ */

export async function resendReceivedMessage(req: Request, res: Response): Promise<void> {
  const note = await findLiveNote(String(req.params.id))
  const open = note.items.filter((i) => !isItemClosed(i))
  if (open.length === 0) {
    throw badRequest('No se puede reenviar el aviso de recibido de una nota entregada o cancelada')
  }
  if (!contactOf(note).phone) throw badRequest('El cliente no tiene número de teléfono')

  const messageId = await enqueueMessage(note, 'templateReceived', note.items)
  // Esperar el resultado real para no decir "enviado" si falló
  const outcome = await messageQueue.waitFor(messageId!)
  res.json({ sent: outcome.status === 'sent', status: outcome.status, error: outcome.error })
}

/** Volver a intentar un WhatsApp que falló (la cola ya reintenta sola los pendientes). */
export async function retryMessage(req: Request, res: Response): Promise<void> {
  const note = await findLiveNote(String(req.params.id))
  const msg = await prisma.whatsAppMessage.findFirst({
    where: { id: String(req.params.messageId), serviceNoteId: note.id }
  })
  if (!msg) throw notFound('Ese mensaje no existe')
  if (msg.status === 'sent') throw badRequest('Ese mensaje ya se envió')
  await prisma.whatsAppMessage.update({
    where: { id: msg.id },
    data: { status: 'pending', attempts: 0, errorMessage: null }
  })
  const outcome = await messageQueue.waitFor(msg.id, 15_000)
  res.json({ sent: outcome.status === 'sent', status: outcome.status, error: outcome.error })
}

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
        summary: `${note.ticketNumber} (${note.client.name}, ${joinSpanish(note.items.map((i) => deviceLabel(i) || 'aparato'))})`,
        device
      },
      tx
    )
  })
  res.json({ deleted: true })
}
