import { Request, Response } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma'
import { badRequest, conflict, notFound } from '../lib/errors'
import { buildSearchText, normalizeText, onlyDigits } from '../lib/text'
import { parse, optionalText, requiredText, phone10, phoneCountry } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'

const LIVE = { deletedAt: null }

const listQuery = z.object({
  q: z.string().trim().optional(),
  withLastNote: z.enum(['true', 'false']).optional(),
  /** Para la lista de Clientes: cuántas notas tiene y su última visita */
  withStats: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional()
})

export async function listClients(req: Request, res: Response): Promise<void> {
  const query = parse(listQuery, req.query)
  const where: Prisma.ClientWhereInput = { ...LIVE }

  if (query.q) {
    const or: Prisma.ClientWhereInput[] = [{ searchText: { contains: normalizeText(query.q) } }]
    // Si escribieron números (con o sin espacios/guiones), buscar también por teléfono
    const digits = onlyDigits(query.q)
    if (digits.length >= 3) or.push({ phone: { contains: digits } })
    where.OR = or
  }

  if (query.withStats === 'true') {
    const rows = await prisma.client.findMany({
      where,
      orderBy: query.q ? { name: 'asc' } : { updatedAt: 'desc' },
      take: query.limit ?? (query.q ? 50 : 200),
      include: {
        _count: { select: { serviceNotes: { where: LIVE } } },
        serviceNotes: { where: LIVE, take: 1, orderBy: { date: 'desc' }, select: { date: true } }
      }
    })
    res.json(
      rows.map(({ _count, serviceNotes, ...c }) => ({
        ...c,
        noteCount: _count.serviceNotes,
        lastVisit: serviceNotes[0]?.date ?? null
      }))
    )
    return
  }

  const clients = await prisma.client.findMany({
    where,
    orderBy: query.q ? { name: 'asc' } : { createdAt: 'desc' },
    take: query.limit ?? (query.q ? 20 : 500),
    include:
      query.withLastNote === 'true'
        ? {
            serviceNotes: {
              where: LIVE,
              take: 1,
              orderBy: { date: 'desc' },
              select: {
                id: true,
                ticketNumber: true,
                date: true,
                items: {
                  orderBy: { position: 'asc' },
                  select: { letter: true, deviceType: true, brand: true, model: true }
                }
              }
            }
          }
        : undefined
  })
  res.json(clients)
}

/** Ficha del cliente (sus notas se piden aparte con /service-notes?clientId=). */
export async function getClient(req: Request, res: Response): Promise<void> {
  const client = await prisma.client.findFirst({
    where: { id: String(req.params.id), ...LIVE },
    include: { _count: { select: { serviceNotes: { where: LIVE } } } }
  })
  if (!client) throw notFound('Cliente no encontrado')
  const { _count, ...rest } = client
  res.json({ ...rest, noteCount: _count.serviceNotes })
}

const createSchema = z.object({
  name: requiredText('El nombre es obligatorio', 120),
  phone: phone10,
  phoneCountry,
  email: optionalText(120),
  address: optionalText(300),
  notes: optionalText(2000)
})

export async function createClient(req: Request, res: Response): Promise<void> {
  const data = parse(createSchema, req.body)

  // El teléfono identifica al cliente: dos personas pueden llamarse igual
  const existing = await prisma.client.findUnique({ where: { phone: data.phone } })
  if (existing) {
    if (existing.deletedAt) {
      // Estaba en la Papelera: se recupera para no perder su historial
      const restored = await prisma.client.update({
        where: { id: existing.id },
        data: { deletedAt: null, deletedBy: null }
      })
      await audit({
        action: 'restore',
        entity: 'client',
        entityId: existing.id,
        summary: `${existing.name} (se recuperó al registrar su teléfono de nuevo)`,
        device: deviceOf(req)
      })
      throw conflict(
        `Ese teléfono ya era de ${existing.name} (estaba en la Papelera y se recuperó)`,
        {
          client: restored
        }
      )
    }
    throw conflict(`Ese teléfono ya está registrado a nombre de ${existing.name}`, {
      client: existing
    })
  }

  const client = await prisma.client.create({
    data: { ...data, searchText: buildSearchText(data.name) }
  })
  res.status(201).json(client)
}

const updateSchema = z.object({
  name: requiredText('El nombre es obligatorio', 120).optional(),
  phone: phone10.optional(),
  phoneCountry: z.enum(['mx', 'us']).optional(),
  email: optionalText(120).optional(),
  address: optionalText(300).optional(),
  notes: optionalText(2000).optional()
})

export async function updateClient(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(updateSchema, req.body)

  const current = await prisma.client.findFirst({ where: { id, ...LIVE } })
  if (!current) throw notFound('Cliente no encontrado')

  if (data.phone && data.phone !== current.phone) {
    const owner = await prisma.client.findUnique({ where: { phone: data.phone } })
    if (owner) {
      throw conflict(
        owner.deletedAt
          ? `Ese teléfono es de ${owner.name}, que está en la Papelera`
          : `Ese teléfono ya es de ${owner.name}`
      )
    }
  }

  const client = await prisma.client.update({
    where: { id },
    data: { ...data, searchText: buildSearchText(data.name ?? current.name) }
  })
  res.json(client)
}

export async function deleteClient(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const client = await prisma.client.findFirst({
    where: { id, ...LIVE },
    include: { _count: { select: { serviceNotes: { where: LIVE } } } }
  })
  if (!client) throw notFound('Cliente no encontrado')

  const notes = client._count.serviceNotes
  if (notes > 0) {
    throw badRequest(
      `No se puede borrar a ${client.name} porque tiene ${notes} nota${notes === 1 ? '' : 's'}. Borra primero sus notas.`
    )
  }

  const device = deviceOf(req)
  await prisma.$transaction(async (tx) => {
    await tx.client.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: device } })
    await audit(
      {
        action: 'delete',
        entity: 'client',
        entityId: id,
        summary: `${client.name} (${client.phone})`,
        device
      },
      tx
    )
  })
  res.json({ deleted: true })
}
