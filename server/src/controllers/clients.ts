import { Request, Response } from 'express'
import prisma from '../lib/prisma'

export async function listClients(req: Request, res: Response) {
  const q = (req.query.q as string | undefined)?.trim()
  const withLastNote = req.query.withLastNote === 'true'

  const where: Record<string, unknown> = {}

  if (q) {
    const digits = q.replace(/\D/g, '')
    const or: Record<string, unknown>[] = [{ name: { contains: q, mode: 'insensitive' as const } }]
    // Si escribieron números (con o sin guiones/espacios), buscar también por teléfono
    if (digits.length >= 3) or.push({ phone: { contains: digits } })
    where.OR = or
  }

  const clients = await prisma.client.findMany({
    where,
    orderBy: q ? { name: 'asc' } : { createdAt: 'desc' },
    take: q ? 20 : undefined,
    include: withLastNote
      ? {
          serviceNotes: {
            take: 1,
            orderBy: { date: 'desc' },
            select: {
              id: true,
              ticketNumber: true,
              deviceType: true,
              brand: true,
              model: true,
              date: true,
              phoneCountry: true
            }
          }
        }
      : undefined
  })

  res.json(clients)
}

export async function createClient(req: Request, res: Response) {
  const { name, phone, email, address, notes } = req.body

  if (!name) {
    res.status(400).json({ error: 'El nombre es obligatorio' })
    return
  }

  const phoneDigits = phone ? String(phone).replace(/\D/g, '') : ''
  if (!phone || phoneDigits.length !== 10) {
    res.status(400).json({ error: 'El teléfono es obligatorio y debe tener 10 dígitos' })
    return
  }

  // El teléfono identifica al cliente: dos personas pueden llamarse igual
  const existing = await prisma.client.findFirst({ where: { phone: phoneDigits } })

  if (existing) {
    res.status(409).json({
      error: `Ese teléfono ya está registrado a nombre de ${existing.name}`,
      client: existing
    })
    return
  }

  const client = await prisma.client.create({
    data: { name: String(name).trim(), phone: phoneDigits, email, address, notes }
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
