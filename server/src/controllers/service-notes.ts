import { Request, Response } from 'express'
import prisma from '../lib/prisma'
import { generateTicketNumber } from '../services/ticket'
import { ensureCatalogEntries } from '../services/catalog'
import { createAndSendWhatsAppMessage, BUSINESS_LOGO_PATH, type PhoneCountry } from '../services/whatsapp.service'

function toPhoneCountry(value: unknown): PhoneCountry {
  return value === 'us' ? 'us' : 'mx'
}

function deviceLabel(deviceType?: string | null, brand?: string | null, model?: string | null): string {
  return [deviceType, brand, model].filter((v) => v && v.trim()).join(' ')
}

function buildReceivedMessage(
  note: {
    ticketNumber: string
    deviceType?: string | null
    brand?: string | null
    model?: string | null
    defect: string | null
    notes?: string | null
  },
  client: { name: string }
): string {
  const ap = deviceLabel(note.deviceType, note.brand, note.model)
  return `[ELECTRONICA CHENTEL]
ID: ${note.ticketNumber}
NOMBRE: ${client.name}
APARATO: ${ap}
FALLA: ${note.defect}
NOTAS: ${note.notes ?? ''}
Gracias por dejar tu equipo con nosotros!
Trabajaremos para notificarte lo antes posible :)`
}

export async function listNotes(req: Request, res: Response) {
  const status = req.query.status as string | undefined
  const deviceType = req.query.deviceType as string | undefined
  const q = req.query.q as string | undefined
  const from = req.query.from as string | undefined
  const to = req.query.to as string | undefined
  const sortBy = (req.query.sortBy as string) || 'date'
  const sortOrder = (req.query.sortOrder as string) === 'asc' ? 'asc' : 'desc'

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {}

  if (status) where.status = status
  if (deviceType) where.deviceType = { contains: deviceType, mode: 'insensitive' }
  if (q) {
    where.OR = [
      { ticketNumber: { contains: q, mode: 'insensitive' } },
      { brand: { contains: q, mode: 'insensitive' } },
      { defect: { contains: q, mode: 'insensitive' } },
      { client: { name: { contains: q, mode: 'insensitive' } } },
      { client: { phone: { contains: q, mode: 'insensitive' } } }
    ]
  }
  if (from || to) {
    where.date = {}
    if (from) where.date.gte = new Date(from)
    if (to) where.date.lte = new Date(to)
  }

  const allowedSortFields = ['ticketNumber', 'deviceType', 'brand', 'status', 'date', 'clientName']
  const actualSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'date'

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let orderBy: any
  if (actualSortBy === 'clientName') {
    orderBy = { client: { name: sortOrder } }
  } else {
    orderBy = { [actualSortBy]: sortOrder }
  }

  const notes = await prisma.serviceNote.findMany({
    where,
    include: {
      client: { select: { id: true, name: true, phone: true } },
      warranty: true,
      receivedBy: { select: { id: true, name: true } },
      repairedBy: { select: { id: true, name: true } }
    },
    orderBy
  })

  res.json(notes)
}

export async function getNote(req: Request, res: Response) {
  const id = req.params.id as string

  const note = await prisma.serviceNote.findUnique({
    where: { id },
    include: {
      client: true,
      warranty: true,
      receivedBy: { select: { id: true, name: true } },
      repairedBy: { select: { id: true, name: true } },
      originalNote: { include: { client: { select: { id: true, name: true } } } },
      warrantyNotes: {
        include: { client: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' }
      },
      whatsappMessages: { orderBy: { createdAt: 'desc' } }
    }
  })

  if (!note) {
    res.status(404).json({ error: 'Nota no encontrada' })
    return
  }

  res.json(note)
}

export async function createNote(req: Request, res: Response) {
  const {
    clientId,
    deviceType,
    brand,
    model,
    serialNumber,
    defect,
    notes,
    estimatedCost,
    finalCost,
    originalNoteId,
    receivedById,
    sendWhatsApp
  } = req.body

  if (!clientId || !brand || !defect) {
    res.status(400).json({ error: 'Faltan campos obligatorios: cliente, marca y defecto' })
    return
  }

  const phoneCountry = toPhoneCountry(req.body.phoneCountry)

  const client = await prisma.client.findUnique({ where: { id: clientId } })
  if (!client) {
    res.status(404).json({ error: 'Cliente no encontrado' })
    return
  }

  // If this is a warranty rework, validate the original note
  if (originalNoteId) {
    const originalNote = await prisma.serviceNote.findUnique({
      where: { id: originalNoteId },
      include: { warranty: true }
    })
    if (!originalNote) {
      res.status(404).json({ error: 'Nota original no encontrada' })
      return
    }
    if (originalNote.status !== 'delivered') {
      res.status(400).json({ error: 'La nota original no ha sido entregada' })
      return
    }
    if (!originalNote.warranty?.isActive || new Date(originalNote.warranty.endDate) < new Date()) {
      res.status(400).json({ error: 'La garantía de la nota original ya no está activa' })
      return
    }
  }

  if (receivedById) {
    const tech = await prisma.technician.findUnique({ where: { id: receivedById } })
    if (!tech) {
      res.status(400).json({ error: 'El técnico seleccionado no existe' })
      return
    }
  }

  // Guarda aparato/marca/falla nuevos en el catálogo y resuelve sinónimos ("cel" → "Smartphone")
  const officialDeviceType = (await ensureCatalogEntries(deviceType, brand, defect)) ?? deviceType

  const ticketNumber = await generateTicketNumber()

  const note = await prisma.serviceNote.create({
    data: {
      ticketNumber,
      clientId,
      deviceType: officialDeviceType,
      brand: String(brand).trim(),
      model,
      serialNumber,
      defect: String(defect).trim(),
      notes,
      receivedById: receivedById || undefined,
      rework: !!originalNoteId,
      originalNoteId: originalNoteId ?? undefined,
      estimatedCost: estimatedCost ?? undefined,
      finalCost: finalCost ?? undefined,
      phoneCountry
    },
    include: { client: { select: { id: true, name: true, phone: true } } }
  })

  // Responder de inmediato; el WhatsApp se manda en segundo plano y queda registrado
  // (enviado o pendiente) en whatsappMessages de la nota.
  res.status(201).json(note)

  if (sendWhatsApp && client.phone) {
    const msg = buildReceivedMessage(note, client)
    createAndSendWhatsAppMessage(
      client.phone,
      msg,
      note.id,
      phoneCountry,
      BUSINESS_LOGO_PATH ?? undefined
    ).catch((err) => console.error('Error enviando WhatsApp de recibido:', err))
  }
}

export async function updateNote(req: Request, res: Response) {
  const id = req.params.id as string
  const {
    deviceType,
    brand,
    model,
    serialNumber,
    defect,
    notes,
    estimatedCost,
    finalCost,
    status,
    workDone,
    receivedById,
    repairedById
  } = req.body

  const validStatuses = ['pending', 'completed', 'delivered', 'cancelled', 'unrepairable']
  if (status && !validStatuses.includes(status)) {
    res
      .status(400)
      .json({
        error:
          'Estado inválido. Los valores válidos son: pendiente, terminado, entregado, cancelado, no tiene arreglo'
      })
    return
  }

  const note = await prisma.serviceNote.update({
    where: { id },
    data: {
      deviceType,
      brand,
      model,
      serialNumber,
      defect,
      notes,
      estimatedCost,
      finalCost,
      status,
      workDone,
      receivedById,
      repairedById
    }
  })

  res.json(note)
}

export async function deliverNote(req: Request, res: Response) {
  const id = req.params.id as string
  const warrantyDays = (req.body.warrantyDays as number) ?? 30
  const finalCost = req.body.finalCost as number | undefined
  const sendWhatsApp = req.body.sendWhatsApp as boolean | undefined
  const workNotes = req.body.workNotes as string | undefined
  const days = warrantyDays

  const note = await prisma.serviceNote.findUnique({
    where: { id },
    include: { warranty: true, client: true }
  })

  if (!note) {
    res.status(404).json({ error: 'Nota no encontrada' })
    return
  }

  // Check if there's already an active warranty — this is a rework
  if (note.warranty?.isActive) {
    await prisma.serviceNote.update({
      where: { id },
      data: { rework: true }
    })
  }

  const endDate = new Date()
  endDate.setDate(endDate.getDate() + days)

  const warranty = await prisma.warranty.upsert({
    where: { serviceNoteId: id },
    update: {
      startDate: new Date(),
      endDate,
      isActive: true
    },
    create: {
      serviceNoteId: id,
      startDate: new Date(),
      endDate
    }
  })

  const now = new Date()
  const timestamp = now.toLocaleDateString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
  const workEntry = workNotes ? `[${timestamp}] ${workNotes}` : ''
  const updatedWorkDone = workEntry
    ? note.workDone
      ? `${note.workDone}\n${workEntry}`
      : workEntry
    : undefined

  await prisma.serviceNote.update({
    where: { id },
    data: {
      status: 'delivered',
      finalCost: finalCost ?? undefined,
      deliveredAt: now,
      workDone: updatedWorkDone
    }
  })

  if (sendWhatsApp && note.client?.phone) {
    const ap = deviceLabel(note.deviceType, note.brand, note.model)
    const msg = `Tu ${ap} fue entregado. Gracias por confiar en nosotros!`
    await createAndSendWhatsAppMessage(
      note.client.phone,
      msg,
      id,
      toPhoneCountry(note.phoneCountry)
    )
  }

  res.json({ noteId: id, status: 'delivered', warranty })
}

export async function createWarrantyNote(req: Request, res: Response) {
  const originalNoteId = req.params.id as string
  const { defect, notes } = req.body

  if (!defect) {
    res.status(400).json({ error: 'El motivo de la garantía es obligatorio' })
    return
  }

  const original = await prisma.serviceNote.findUnique({
    where: { id: originalNoteId },
    include: { client: true, warranty: true }
  })

  if (!original) {
    res.status(404).json({ error: 'Nota original no encontrada' })
    return
  }
  if (original.status !== 'delivered') {
    res.status(400).json({ error: 'La nota original no ha sido entregada' })
    return
  }

  // Walk up the rework chain to find the root original note
  let rootNote = original
  while (rootNote.originalNoteId) {
    const parent = await prisma.serviceNote.findUnique({
      where: { id: rootNote.originalNoteId },
      include: { client: true, warranty: true }
    })
    if (!parent) break
    rootNote = parent
  }

  if (!rootNote.warranty?.isActive || new Date(rootNote.warranty.endDate) < new Date()) {
    res.status(400).json({ error: 'La garantía de la nota original ya no está activa' })
    return
  }

  const ticketNumber = await generateTicketNumber()

  const originalRef = `Garantía del ticket ${rootNote.ticketNumber}`
  const fullNotes = notes ? `${notes}\n${originalRef}` : originalRef

  const newNote = await prisma.serviceNote.create({
    data: {
      ticketNumber,
      clientId: rootNote.clientId,
      deviceType: rootNote.deviceType,
      brand: rootNote.brand,
      model: rootNote.model,
      serialNumber: rootNote.serialNumber,
      defect,
      notes: fullNotes,
      rework: true,
      originalNoteId: rootNote.id,
      estimatedCost: 0
    },
    include: { client: { select: { id: true, name: true, phone: true } } }
  })

  res.status(201).json(newNote)
}

export async function notifyClient(req: Request, res: Response) {
  const id = req.params.id as string
  const workNotes = req.body.workNotes as string | undefined
  const finalCost = req.body.finalCost as number | undefined
  const sendWhatsApp = req.body.sendWhatsApp as boolean | undefined

  const note = await prisma.serviceNote.findUnique({
    where: { id },
    include: { client: true }
  })

  if (!note) {
    res.status(404).json({ error: 'Nota no encontrada' })
    return
  }

  if (note.status === 'delivered' || note.status === 'cancelled') {
    res.status(400).json({ error: 'No se puede notificar una nota entregada o cancelada' })
    return
  }

  if (note.notifiedAt) {
    res.status(400).json({ error: 'El cliente ya fue notificado' })
    return
  }

  if (sendWhatsApp && note.client?.phone) {
    const ap = deviceLabel(note.deviceType, note.brand, note.model)
    const price = finalCost ?? note.finalCost ?? note.estimatedCost ?? null
    const workText = workNotes || note.workDone
    const lines: string[] = []
    if (workText) lines.push(`Trabajo realizado: ${workText}`)
    if (price != null) lines.push(`Costo: $${Number(price).toFixed(2)}`)
    const body = lines.join('\n')
    const msg = `Tu ${ap} con falla: "${note.defect}" ya está listo para su recolección.
${body ? body + '\n' : ''}Te esperamos!
Horario: Lunes - Domingo, 11AM - 8PM.`
    await createAndSendWhatsAppMessage(
      note.client.phone,
      msg,
      id,
      toPhoneCountry(note.phoneCountry)
    )
  }

  const now = new Date()
  const timestamp = now.toLocaleDateString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
  const workEntry = workNotes ? `[${timestamp}] ${workNotes}` : ''
  const updatedWorkDone = workEntry
    ? note.workDone
      ? `${note.workDone}\n${workEntry}`
      : workEntry
    : undefined

  const updated = await prisma.serviceNote.update({
    where: { id },
    data: {
      notifiedAt: now,
      status: note.status !== 'completed' ? 'completed' : undefined,
      workDone: updatedWorkDone,
      finalCost: finalCost ?? undefined
    }
  })

  res.json(updated)
}

export async function resendReceivedMessage(req: Request, res: Response) {
  const id = req.params.id as string

  const note = await prisma.serviceNote.findUnique({
    where: { id },
    include: { client: true }
  })
  if (!note) {
    res.status(404).json({ error: 'Nota no encontrada' })
    return
  }
  if (note.status === 'delivered' || note.status === 'cancelled') {
    res.status(400).json({
      error: 'No se puede reenviar el aviso de recibido de una nota entregada o cancelada'
    })
    return
  }
  if (!note.client?.phone) {
    res.status(400).json({ error: 'El cliente no tiene número de teléfono' })
    return
  }

  const msg = buildReceivedMessage(note, note.client)
  await createAndSendWhatsAppMessage(
    note.client.phone,
    msg,
    id,
    toPhoneCountry(note.phoneCountry),
    BUSINESS_LOGO_PATH ?? undefined
  )
  res.json({ sent: true })
}

export async function deleteNote(req: Request, res: Response) {
  const id = req.params.id as string

  const note = await prisma.serviceNote.findUnique({ where: { id } })
  if (!note) {
    res.status(404).json({ error: 'Nota no encontrada' })
    return
  }

  await prisma.serviceNote.delete({ where: { id } })
  res.json({ deleted: true })
}
