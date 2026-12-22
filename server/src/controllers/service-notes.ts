import { Request, Response } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma'
import { badRequest, notFound } from '../lib/errors'
import { buildSearchText, normalizeText, onlyDigits } from '../lib/text'
import { parse, optionalText, requiredText, optionalMoney, NOTE_STATUSES } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { nextTicket } from '../services/ticket'
import { ensureCatalogEntries } from '../services/catalog'
import { getSettings, renderTemplate } from '../services/settings'
import { messageQueue } from '../services/message-queue'
import { audit } from '../services/audit'

const LIVE = { deletedAt: null }

const listInclude = {
  client: { select: { id: true, name: true, phone: true, phoneCountry: true } },
  warranty: true,
  receivedBy: { select: { id: true, name: true } },
  repairedBy: { select: { id: true, name: true } }
} satisfies Prisma.ServiceNoteInclude

function deviceLabel(
  deviceType?: string | null,
  brand?: string | null,
  model?: string | null
): string {
  return [deviceType, brand, model].filter((v) => v && v.trim()).join(' ')
}

function noteSearchText(n: {
  ticketNumber: string
  deviceType?: string | null
  brand: string
  model?: string | null
  serialNumber?: string | null
  defect: string
}): string {
  return buildSearchText(n.ticketNumber, n.deviceType, n.brand, n.model, n.serialNumber, n.defect)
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

async function findLiveNote(
  id: string
): Promise<Prisma.ServiceNoteGetPayload<{ include: { client: true; warranty: true } }>> {
  const note = await prisma.serviceNote.findFirst({
    where: { id, ...LIVE },
    include: { client: true, warranty: true }
  })
  if (!note) throw notFound('Nota no encontrada')
  return note
}

/* ------------------------------------------------------------------ */
/*  Lista y detalle                                                    */
/* ------------------------------------------------------------------ */

const listQuery = z.object({
  status: z.enum(NOTE_STATUSES).optional(),
  deviceType: z.string().trim().optional(),
  q: z.string().trim().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  sortBy: z
    .enum(['ticketNumber', 'deviceType', 'brand', 'status', 'date', 'clientName'])
    .catch('date'),
  sortOrder: z.enum(['asc', 'desc']).catch('desc'),
  limit: z.coerce.number().int().min(1).max(1000).catch(300)
})

export async function listNotes(req: Request, res: Response): Promise<void> {
  const query = parse(listQuery, req.query)
  const where: Prisma.ServiceNoteWhereInput = { ...LIVE }

  if (query.status) where.status = query.status
  if (query.deviceType) where.deviceType = query.deviceType
  if (query.q) {
    const key = normalizeText(query.q)
    const digits = onlyDigits(query.q)
    const or: Prisma.ServiceNoteWhereInput[] = [
      { searchText: { contains: key } },
      { client: { searchText: { contains: key } } }
    ]
    if (digits.length >= 3) or.push({ client: { phone: { contains: digits } } })
    where.OR = or
  }
  if (query.from || query.to) {
    where.date = {}
    if (query.from) where.date.gte = new Date(query.from)
    if (query.to) where.date.lte = new Date(query.to)
  }

  const orderBy: Prisma.ServiceNoteOrderByWithRelationInput =
    query.sortBy === 'clientName'
      ? { client: { name: query.sortOrder } }
      : query.sortBy === 'ticketNumber'
        ? { ticketSeq: query.sortOrder }
        : { [query.sortBy]: query.sortOrder }

  const notes = await prisma.serviceNote.findMany({
    where,
    include: listInclude,
    orderBy,
    take: query.limit
  })
  res.json(notes)
}

/** Cuántas notas hay en cada estado (para las pestañas de la lista). */
export async function countNotes(_req: Request, res: Response): Promise<void> {
  const groups = await prisma.serviceNote.groupBy({
    by: ['status'],
    where: LIVE,
    _count: { _all: true }
  })
  const counts: Record<string, number> = Object.fromEntries(NOTE_STATUSES.map((s) => [s, 0]))
  let total = 0
  for (const g of groups) {
    counts[g.status] = g._count._all
    total += g._count._all
  }
  res.json({ ...counts, total })
}

export async function getNote(req: Request, res: Response): Promise<void> {
  const note = await prisma.serviceNote.findFirst({
    where: { id: String(req.params.id), ...LIVE },
    include: {
      client: true,
      warranty: true,
      receivedBy: { select: { id: true, name: true } },
      repairedBy: { select: { id: true, name: true } },
      originalNote: { include: { client: { select: { id: true, name: true } } } },
      warrantyNotes: {
        where: LIVE,
        include: { client: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' }
      },
      whatsappMessages: { orderBy: { createdAt: 'desc' } }
    }
  })
  if (!note) throw notFound('Nota no encontrada')
  res.json(note)
}

/* ------------------------------------------------------------------ */
/*  Crear                                                              */
/* ------------------------------------------------------------------ */

const createSchema = z.object({
  clientId: requiredText('Falta el cliente'),
  deviceType: optionalText(120),
  brand: requiredText('Falta la marca', 120),
  model: optionalText(120),
  serialNumber: optionalText(120),
  defect: requiredText('Falta la falla', 500),
  notes: optionalText(2000),
  estimatedCost: optionalMoney,
  finalCost: optionalMoney,
  originalNoteId: optionalText(60),
  receivedById: optionalText(60),
  sendWhatsApp: z.boolean().default(true)
})

export async function createNote(req: Request, res: Response): Promise<void> {
  const data = parse(createSchema, req.body)

  const client = await prisma.client.findFirst({ where: { id: data.clientId, ...LIVE } })
  if (!client) throw notFound('Cliente no encontrado')

  if (data.originalNoteId) {
    const original = await prisma.serviceNote.findFirst({
      where: { id: data.originalNoteId, ...LIVE },
      include: { warranty: true }
    })
    if (!original) throw notFound('Nota original no encontrada')
    if (original.status !== 'delivered') throw badRequest('La nota original no ha sido entregada')
    if (!original.warranty?.isActive || original.warranty.endDate < new Date()) {
      throw badRequest('La garantía de la nota original ya no está activa')
    }
  }

  if (data.receivedById) {
    const tech = await prisma.technician.findUnique({ where: { id: data.receivedById } })
    if (!tech) throw badRequest('El técnico seleccionado no existe')
  }

  // Todo o nada: catálogo, folio y nota se guardan juntos
  const note = await prisma.$transaction(async (tx) => {
    const officialType =
      (await ensureCatalogEntries(tx, data.deviceType, data.brand, data.defect)) ?? data.deviceType
    const ticket = await nextTicket(tx)
    return tx.serviceNote.create({
      data: {
        ...ticket,
        clientId: client.id,
        deviceType: officialType,
        brand: data.brand,
        model: data.model,
        serialNumber: data.serialNumber,
        defect: data.defect,
        notes: data.notes,
        receivedById: data.receivedById,
        rework: !!data.originalNoteId,
        originalNoteId: data.originalNoteId,
        estimatedCost: data.estimatedCost,
        finalCost: data.finalCost,
        searchText: noteSearchText({ ...ticket, ...data, deviceType: officialType })
      },
      include: { client: { select: { id: true, name: true, phone: true, phoneCountry: true } } }
    })
  })

  // Responder de inmediato; el aviso queda en la cola y se manda en segundo plano
  res.status(201).json(note)

  if (data.sendWhatsApp && client.phone) {
    const settings = await getSettings()
    await messageQueue.enqueue({
      to: client.phone,
      phoneCountry: client.phoneCountry,
      serviceNoteId: note.id,
      withLogo: true,
      message: renderTemplate(settings.templateReceived, {
        folio: note.ticketNumber,
        nombre: client.name,
        aparato: deviceLabel(note.deviceType, note.brand, note.model),
        falla: note.defect,
        notas: note.notes,
        horario: settings.businessHours,
        taller: settings.businessName
      })
    })
  }
}

/* ------------------------------------------------------------------ */
/*  Editar                                                             */
/* ------------------------------------------------------------------ */

const updateSchema = z.object({
  deviceType: optionalText(120).optional(),
  brand: requiredText('Falta la marca', 120).optional(),
  model: optionalText(120).optional(),
  serialNumber: optionalText(120).optional(),
  defect: requiredText('Falta la falla', 500).optional(),
  notes: optionalText(2000).optional(),
  estimatedCost: optionalMoney.optional(),
  finalCost: optionalMoney.optional(),
  status: z.enum(NOTE_STATUSES, { errorMap: () => ({ message: 'Estado inválido' }) }).optional(),
  workDone: optionalText(5000).optional(),
  receivedById: optionalText(60).optional(),
  repairedById: optionalText(60).optional()
})

const STATUS_LABEL: Record<string, string> = {
  pending: 'En taller',
  completed: 'Listo para entregar',
  delivered: 'Entregado',
  unrepairable: 'No tiene arreglo',
  cancelled: 'Cancelado'
}

export async function updateNote(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(updateSchema, req.body)
  const current = await findLiveNote(id)

  // "Listo" y "Entregado" solo se ponen con sus botones (avisan al cliente y crean la garantía)
  if (data.status && data.status !== current.status) {
    if (data.status === 'completed')
      throw badRequest('Para marcarla como lista usa el botón "Avisar que está listo"')
    if (data.status === 'delivered') throw badRequest('Para entregarla usa el botón "Entregar"')
  }

  const merged = { ...current, ...stripUndefined(data) }
  const note = await prisma.$transaction(async (tx) => {
    const updated = await tx.serviceNote.update({
      where: { id },
      data: { ...data, searchText: noteSearchText(merged) }
    })
    if (data.status && data.status !== current.status) {
      await audit(
        {
          action: 'status',
          entity: 'note',
          entityId: id,
          summary: `${current.ticketNumber}: ${STATUS_LABEL[current.status] ?? current.status} → ${STATUS_LABEL[data.status]}`,
          device: deviceOf(req)
        },
        tx
      )
    }
    return updated
  })
  res.json(note)
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>
}

/* ------------------------------------------------------------------ */
/*  Avisar que está listo, entregar y garantía                         */
/* ------------------------------------------------------------------ */

const notifySchema = z.object({
  workNotes: optionalText(2000),
  finalCost: optionalMoney,
  sendWhatsApp: z.boolean().default(true)
})

export async function notifyClient(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(notifySchema, req.body)
  const note = await findLiveNote(id)

  if (note.status === 'delivered' || note.status === 'cancelled') {
    throw badRequest('No se puede avisar de una nota entregada o cancelada')
  }
  if (note.notifiedAt) throw badRequest('Al cliente ya se le avisó')

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.serviceNote.update({
      where: { id },
      data: {
        notifiedAt: new Date(),
        status: 'completed',
        workDone: appendWork(note.workDone, data.workNotes),
        finalCost: data.finalCost ?? undefined
      }
    })
    await audit(
      {
        action: 'notify',
        entity: 'note',
        entityId: id,
        summary: `${note.ticketNumber}: listo para entregar`,
        device: deviceOf(req)
      },
      tx
    )
    return result
  })

  res.json(updated)

  if (data.sendWhatsApp && note.client.phone) {
    const settings = await getSettings()
    await messageQueue.enqueue({
      to: note.client.phone,
      phoneCountry: note.client.phoneCountry,
      serviceNoteId: id,
      message: renderTemplate(settings.templateReady, {
        folio: note.ticketNumber,
        nombre: note.client.name,
        aparato: deviceLabel(note.deviceType, note.brand, note.model),
        falla: note.defect,
        trabajo: data.workNotes || note.workDone,
        costo: money(data.finalCost ?? note.finalCost ?? note.estimatedCost),
        horario: settings.businessHours,
        taller: settings.businessName
      })
    })
  }
}

const deliverSchema = z.object({
  warrantyDays: z.coerce
    .number({ invalid_type_error: 'Los días de garantía deben ser un número' })
    .int()
    .min(0, 'Los días de garantía no pueden ser negativos')
    .max(730, 'Máximo 730 días de garantía')
    .optional(),
  finalCost: optionalMoney,
  sendWhatsApp: z.boolean().default(true),
  workNotes: optionalText(2000)
})

export async function deliverNote(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(deliverSchema, req.body)
  const note = await findLiveNote(id)
  if (note.status === 'delivered') throw badRequest('Esta nota ya fue entregada')

  const settings = await getSettings()
  const days = data.warrantyDays ?? settings.warrantyDays
  const now = new Date()
  const endDate = new Date(now)
  endDate.setDate(endDate.getDate() + days)

  // Garantía y entrega se guardan juntas: o queda todo, o nada
  const warranty = await prisma.$transaction(async (tx) => {
    const w = await tx.warranty.upsert({
      where: { serviceNoteId: id },
      update: { startDate: now, endDate, isActive: true },
      create: { serviceNoteId: id, startDate: now, endDate }
    })
    await tx.serviceNote.update({
      where: { id },
      data: {
        status: 'delivered',
        deliveredAt: now,
        rework: note.warranty?.isActive ? true : undefined,
        finalCost: data.finalCost ?? undefined,
        workDone: appendWork(note.workDone, data.workNotes)
      }
    })
    await audit(
      {
        action: 'deliver',
        entity: 'note',
        entityId: id,
        summary: `${note.ticketNumber}: entregado (${days} días de garantía)`,
        device: deviceOf(req)
      },
      tx
    )
    return w
  })

  res.json({ noteId: id, status: 'delivered', warranty })

  if (data.sendWhatsApp && note.client.phone) {
    await messageQueue.enqueue({
      to: note.client.phone,
      phoneCountry: note.client.phoneCountry,
      serviceNoteId: id,
      message: renderTemplate(settings.templateDelivered, {
        folio: note.ticketNumber,
        nombre: note.client.name,
        aparato: deviceLabel(note.deviceType, note.brand, note.model),
        falla: note.defect,
        costo: money(data.finalCost ?? note.finalCost),
        horario: settings.businessHours,
        taller: settings.businessName
      })
    })
  }
}

const warrantySchema = z.object({
  defect: requiredText('Escribe el motivo de la garantía', 500),
  notes: optionalText(2000)
})

export async function createWarrantyNote(req: Request, res: Response): Promise<void> {
  const data = parse(warrantySchema, req.body)
  const original = await findLiveNote(String(req.params.id))
  if (original.status !== 'delivered') throw badRequest('La nota original no ha sido entregada')

  // Subir por la cadena de reingresos hasta la nota original
  let root = original
  const seen = new Set<string>([root.id])
  while (root.originalNoteId && !seen.has(root.originalNoteId)) {
    const parent = await prisma.serviceNote.findUnique({
      where: { id: root.originalNoteId },
      include: { client: true, warranty: true }
    })
    if (!parent) break
    seen.add(parent.id)
    root = parent
  }

  if (!root.warranty?.isActive || root.warranty.endDate < new Date()) {
    throw badRequest('La garantía de la nota original ya no está activa')
  }

  const originalRef = `Garantía del ticket ${root.ticketNumber}`
  const newNote = await prisma.$transaction(async (tx) => {
    const ticket = await nextTicket(tx)
    return tx.serviceNote.create({
      data: {
        ...ticket,
        clientId: root.clientId,
        deviceType: root.deviceType,
        brand: root.brand,
        model: root.model,
        serialNumber: root.serialNumber,
        defect: data.defect,
        notes: data.notes ? `${data.notes}\n${originalRef}` : originalRef,
        rework: true,
        originalNoteId: root.id,
        estimatedCost: 0,
        searchText: noteSearchText({ ...ticket, ...root, defect: data.defect })
      },
      include: { client: { select: { id: true, name: true, phone: true, phoneCountry: true } } }
    })
  })
  res.status(201).json(newNote)
}

/* ------------------------------------------------------------------ */
/*  WhatsApp de recibido y borrar                                      */
/* ------------------------------------------------------------------ */

export async function resendReceivedMessage(req: Request, res: Response): Promise<void> {
  const note = await findLiveNote(String(req.params.id))
  if (note.status === 'delivered' || note.status === 'cancelled') {
    throw badRequest('No se puede reenviar el aviso de recibido de una nota entregada o cancelada')
  }
  if (!note.client.phone) throw badRequest('El cliente no tiene número de teléfono')

  const settings = await getSettings()
  const messageId = await messageQueue.enqueue({
    to: note.client.phone,
    phoneCountry: note.client.phoneCountry,
    serviceNoteId: note.id,
    withLogo: true,
    message: renderTemplate(settings.templateReceived, {
      folio: note.ticketNumber,
      nombre: note.client.name,
      aparato: deviceLabel(note.deviceType, note.brand, note.model),
      falla: note.defect,
      notas: note.notes,
      horario: settings.businessHours,
      taller: settings.businessName
    })
  })
  // Esperar el resultado real para no decir "enviado" si falló
  const outcome = await messageQueue.waitFor(messageId)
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
        summary: `${note.ticketNumber} (${note.client.name}, ${deviceLabel(note.deviceType, note.brand, note.model)})`,
        device
      },
      tx
    )
  })
  res.json({ deleted: true })
}
