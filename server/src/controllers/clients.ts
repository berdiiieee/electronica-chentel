import { Request, Response } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma'
import { badRequest, conflict, notFound } from '../lib/errors'
import { buildSearchText, normalizeText, onlyDigits } from '../lib/text'
import { parse, optionalText, requiredText, phone10, phoneCountry } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { ensureClientPhone, phoneOwner, phoneTakenError } from '../services/client-phones'

const LIVE = { deletedAt: null }
const phonesSelect = {
  orderBy: { createdAt: 'asc' },
  select: { id: true, phone: true, phoneCountry: true }
} satisfies Prisma.Client$phonesArgs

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
    if (digits.length >= 3) {
      or.push({ phone: { contains: digits } })
      or.push({ phones: { some: { phone: { contains: digits } } } })
    }
    where.OR = or
  }

  if (query.withStats === 'true') {
    // Sin búsqueda van todos (la pantalla los enseña de 100 en 100), por su última visita
    const rows = await prisma.client.findMany({
      where,
      orderBy: query.q ? { name: 'asc' } : { createdAt: 'desc' },
      take: query.limit ?? (query.q ? 200 : undefined),
      include: {
        _count: { select: { serviceNotes: { where: LIVE } } },
        serviceNotes: {
          where: LIVE,
          take: 1,
          orderBy: { date: 'desc' },
          select: { id: true, date: true }
        },
        phones: phonesSelect
      }
    })
    // Cuántas notas tiene cada cliente todavía en el taller (en reparación o lista)
    const inShop = new Map(
      (
        await prisma.serviceNote.groupBy({
          by: ['clientId'],
          where: { ...LIVE, status: { in: ['pending', 'completed'] } },
          _count: { _all: true }
        })
      ).map((g) => [g.clientId, g._count._all])
    )
    // El primer aparato de la nota más reciente de cada uno. Va aparte y en tandas de
    // 500, sin orderBy: con miles de ids, Prisma parte la lista y al ordenarla truena
    // ("no entry found for key")
    const lastNoteIds = rows.flatMap((r) => r.serviceNotes.map((n) => n.id))
    type LastItem = { deviceType: string | null; brand: string; model: string | null }
    const lastItem = new Map<string, LastItem & { position: number }>()
    for (let i = 0; i < lastNoteIds.length; i += 500) {
      const items = await prisma.noteItem.findMany({
        where: { noteId: { in: lastNoteIds.slice(i, i + 500) } },
        select: { noteId: true, position: true, deviceType: true, brand: true, model: true }
      })
      for (const it of items) {
        const prev = lastItem.get(it.noteId)
        if (!prev || it.position < prev.position) lastItem.set(it.noteId, it)
      }
    }
    const firstItem = (noteId: string | undefined): LastItem | null => {
      const it = noteId ? lastItem.get(noteId) : undefined
      return it ? { deviceType: it.deviceType, brand: it.brand, model: it.model } : null
    }
    const list = rows.map(({ _count, serviceNotes, ...c }) => ({
      ...c,
      noteCount: _count.serviceNotes,
      inShop: inShop.get(c.id) ?? 0,
      lastVisit: serviceNotes[0]?.date ?? null,
      lastItem: firstItem(serviceNotes[0]?.id)
    }))
    if (!query.q) {
      // Los que vinieron más recientemente primero; los que no tienen notas, al final
      const time = (d: Date | null): number => (d ? d.getTime() : -Infinity)
      list.sort((a, b) => time(b.lastVisit) - time(a.lastVisit))
    }
    res.json(list)
    return
  }

  const clients = await prisma.client.findMany({
    where,
    orderBy: query.q ? { name: 'asc' } : { createdAt: 'desc' },
    take: query.limit ?? (query.q ? 20 : 500),
    include:
      query.withLastNote === 'true'
        ? {
            phones: phonesSelect,
            serviceNotes: {
              where: LIVE,
              take: 1,
              orderBy: { date: 'desc' },
              select: {
                id: true,
                ticketNumber: true,
                date: true,
                contactPhone: true,
                contactCountry: true,
                items: {
                  orderBy: { position: 'asc' },
                  select: { letter: true, deviceType: true, brand: true, model: true }
                }
              }
            }
          }
        : { phones: phonesSelect }
  })
  res.json(clients)
}

/** Ficha del cliente (sus notas se piden aparte con /service-notes?clientId=). */
export async function getClient(req: Request, res: Response): Promise<void> {
  const client = await prisma.client.findFirst({
    where: { id: String(req.params.id), ...LIVE },
    include: { _count: { select: { serviceNotes: { where: LIVE } } }, phones: phonesSelect }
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

  const extraOwner = await phoneOwner(prisma, data.phone)
  if (extraOwner) {
    throw conflict(`Ese teléfono ya está registrado a nombre de ${extraOwner.name}`, {
      client: await prisma.client.findUnique({ where: { id: extraOwner.id } })
    })
  }

  const client = await prisma.client.create({
    data: { ...data, searchText: buildSearchText(data.name) },
    include: { phones: phonesSelect }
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

  const client = await prisma.$transaction(async (tx) => {
    if (data.phone && data.phone !== current.phone) {
      const owner = await phoneOwner(tx, data.phone)
      if (owner && owner.id !== id) throw phoneTakenError(owner)
      if (owner) {
        // Era uno de sus otros números: pasa a principal y el principal de antes
        // se queda como otro número (no se pierde)
        await tx.clientPhone.delete({ where: { phone: data.phone } })
        await tx.client.update({ where: { id }, data: { phone: data.phone } })
        await tx.clientPhone.create({
          data: { clientId: id, phone: current.phone, phoneCountry: current.phoneCountry }
        })
      }
    }
    return tx.client.update({
      where: { id },
      data: {
        ...data,
        searchText: buildSearchText(data.name ?? current.name, current.otherNames)
      },
      include: { phones: phonesSelect }
    })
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

/* ------------------------------------------------------------------ */
/*  Otros números del cliente                                          */
/* ------------------------------------------------------------------ */

const phoneSchema = z.object({ phone: phone10, phoneCountry })

async function liveClient(id: string): Promise<{ id: string; name: string; phone: string }> {
  const client = await prisma.client.findFirst({
    where: { id, ...LIVE },
    select: { id: true, name: true, phone: true }
  })
  if (!client) throw notFound('Cliente no encontrado')
  return client
}

async function clientWithPhones(id: string): Promise<unknown> {
  return prisma.client.findUnique({ where: { id }, include: { phones: phonesSelect } })
}

/** Agregar otro número al cliente. */
export async function addClientPhone(req: Request, res: Response): Promise<void> {
  const client = await liveClient(String(req.params.id))
  const data = parse(phoneSchema, req.body)
  await prisma.$transaction(async (tx) => {
    const added = await ensureClientPhone(tx, client, data.phone, data.phoneCountry)
    if (!added) throw conflict(`${client.name} ya tiene ese número`)
    await audit(
      {
        action: 'update',
        entity: 'client',
        entityId: client.id,
        summary: `${client.name}: se agregó el número ${data.phone}`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.status(201).json(await clientWithPhones(client.id))
}

/** Quitar uno de los otros números (el principal no se quita: se cambia). */
export async function removeClientPhone(req: Request, res: Response): Promise<void> {
  const client = await liveClient(String(req.params.id))
  const phone = await prisma.clientPhone.findFirst({
    where: { id: String(req.params.phoneId), clientId: client.id }
  })
  if (!phone) throw notFound('Ese número ya no está')
  await prisma.$transaction(async (tx) => {
    await tx.clientPhone.delete({ where: { id: phone.id } })
    await audit(
      {
        action: 'update',
        entity: 'client',
        entityId: client.id,
        summary: `${client.name}: se quitó el número ${phone.phone}`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.json(await clientWithPhones(client.id))
}

/** Hacer principal uno de los otros números (el principal de antes queda como otro). */
export async function makeMainPhone(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const current = await prisma.client.findFirst({ where: { id, ...LIVE } })
  if (!current) throw notFound('Cliente no encontrado')
  const phone = await prisma.clientPhone.findFirst({
    where: { id: String(req.params.phoneId), clientId: id }
  })
  if (!phone) throw notFound('Ese número ya no está')
  await prisma.$transaction(async (tx) => {
    await tx.clientPhone.delete({ where: { id: phone.id } })
    await tx.client.update({
      where: { id },
      data: { phone: phone.phone, phoneCountry: phone.phoneCountry }
    })
    await tx.clientPhone.create({
      data: { clientId: id, phone: current.phone, phoneCountry: current.phoneCountry }
    })
    await audit(
      {
        action: 'update',
        entity: 'client',
        entityId: id,
        summary: `${current.name}: el número principal ahora es ${phone.phone}`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.json(await clientWithPhones(id))
}
