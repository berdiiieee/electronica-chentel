import { Request, Response } from 'express'
import prisma from '../lib/prisma'

export async function listClients(req: Request, res: Response) {
  const q = req.query.q as string | undefined
  const showGuests = req.query.guests === 'true'

  const where: Record<string, unknown> = {}

  if (!showGuests) {
    where.isGuest = false
  }

  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' as const } },
      { phone: { contains: q, mode: 'insensitive' as const } }
    ]
  }

  const clients = await prisma.client.findMany({
    where,
    orderBy: { createdAt: 'desc' }
  })

  res.json(clients)
}

export async function checkDuplicate(req: Request, res: Response) {
  const name = req.query.name as string
  const phone = req.query.phone as string | undefined

  if (!name) {
    res.status(400).json({ error: 'El nombre es obligatorio' })
    return
  }

  const where: Record<string, unknown> = {
    name: { equals: name, mode: 'insensitive' }
  }

  if (phone) {
    where.phone = phone
  }

  const existing = await prisma.client.findFirst({ where })

  res.json({ duplicate: !!existing, client: existing })
}

export async function createClient(req: Request, res: Response) {
  const { name, phone, email, address, notes, isGuest } = req.body

  if (!name) {
    res.status(400).json({ error: 'El nombre es obligatorio' })
    return
  }

  const phoneDigits = phone ? String(phone).replace(/\D/g, '') : ''
  if (!phone || phoneDigits.length !== 10) {
    res.status(400).json({ error: 'El teléfono es obligatorio y debe tener 10 dígitos' })
    return
  }

  const existing = await prisma.client.findFirst({
    where: {
      name: { equals: name, mode: 'insensitive' }
    }
  })

  if (existing) {
    res.status(409).json({
      error: 'Ya existe un cliente con ese nombre',
      client: existing
    })
    return
  }

  const client = await prisma.client.create({
    data: { name, phone: phoneDigits, email, address, notes, isGuest: isGuest ?? false }
  })

  res.status(201).json(client)
}

export async function updateClient(req: Request, res: Response) {
  const id = req.params.id as string
  const { name, phone, email, address, notes } = req.body

  const existing = await prisma.client.findUnique({ where: { id } })
  if (!existing) {
    res.status(404).json({ error: 'Cliente no encontrado' })
    return
  }

  const phoneDigits = phone !== undefined ? String(phone).replace(/\D/g, '') : ''
  if (phone !== undefined && (!phone || phoneDigits.length !== 10)) {
    res.status(400).json({ error: 'El teléfono es obligatorio y debe tener 10 dígitos' })
    return
  }

  const client = await prisma.client.update({
    where: { id },
    data: { name, phone: phone !== undefined ? phoneDigits : undefined, email, address, notes }
  })

  res.json(client)
}

export async function deleteClient(req: Request, res: Response) {
  const id = req.params.id as string

  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      serviceNotes: { select: { id: true } }
    }
  })

  if (!client) {
    res.status(404).json({ error: 'Cliente no encontrado' })
    return
  }

  if (client.serviceNotes.length > 0) {
    res.status(400).json({
      error: `No se puede eliminar el cliente porque tiene ${client.serviceNotes.length} nota(s) de servicio asociadas.`
    })
    return
  }

  await prisma.client.delete({ where: { id } })
  res.json({ deleted: true })
}
