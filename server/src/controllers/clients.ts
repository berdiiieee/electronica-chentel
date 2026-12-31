import { Request, Response } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma'
import { badRequest, conflict, notFound } from '../lib/errors'
import { buildSearchText } from '../lib/text'
import { parse, optionalText, requiredText, phone10, phoneCountry } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { mergeClients } from '../services/merge-clients'
import {
  ensureClientPhone,
  phoneOwner,
  phoneTakenError,
  setMainPhone
} from '../services/client-phones'
import {
  bestFirst,
  clientWhere,
  phonesSelect,
  searchClients,
  withLastNote
} from '../services/client-search'

const LIVE = { deletedAt: null }
const OPEN_STATUSES = ['pending', 'completed']

const listQuery = z.object({
  q: z.string().trim().optional(),
  withLastNote: z.enum(['true', 'false']).optional(),
  /** Para la lista de Clientes: cuántas notas tiene y su última visita */
  withStats: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional()
})

export async function listClients(req: Request, res: Response): Promise<void> {
  const query = parse(listQuery, req.query)
  const where: Prisma.ClientWhereInput = query.q ? clientWhere(query.q) : { ...LIVE }

  if (query.withStats === 'true') {
    // Van todos (la pantalla los enseña de 100 en 100): cortar aquí dejaba fuera a algunos
    const rows = await prisma.client.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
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
    if (query.q) {
      res.json(bestFirst(query.q, list, (c) => c.lastVisit))
      return
    }
    // Los que vinieron más recientemente primero; los que no tienen notas, al final
    const time = (d: Date | null): number => (d ? d.getTime() : -Infinity)
    list.sort((a, b) => time(b.lastVisit) - time(a.lastVisit))
    res.json(list)
    return
  }

  const clients = await prisma.client.findMany({
    where,
    orderBy: query.q ? { name: 'asc' } : { createdAt: 'desc' },
    take: query.limit ?? (query.q ? 20 : 500),
    include: query.withLastNote === 'true' ? withLastNote : { phones: phonesSelect }
  })
  res.json(clients)
}

const searchQuery = z.object({
  q: requiredText('Escribe el nombre o el teléfono', 100),
  limit: z.coerce.number().int().min(1).max(50).default(30)
})

/** Para elegir al cliente en Nueva nota: los mejores primero y cuántos hay en total. */
export async function searchClientsHandler(req: Request, res: Response): Promise<void> {
  const { q, limit } = parse(searchQuery, req.query)
  res.json(await searchClients(q, limit))
}

/**
 * Ficha del cliente. De sus notas solo trae la última (para proponer el número al que se le
 * avisó); todas se piden aparte con /service-notes?clientId=.
 */
export async function getClient(req: Request, res: Response): Promise<void> {
  const client = await prisma.client.findFirst({
    where: { id: String(req.params.id), ...LIVE },
    include: { _count: { select: { serviceNotes: { where: LIVE } } }, ...withLastNote }
  })
  if (!client) throw notFound('Cliente no encontrado')
  const { _count, ...rest } = client
  res.json({ ...rest, noteCount: _count.serviceNotes })
}

const createSchema = z.object({
  name: requiredText('El nombre es obligatorio', 120),
  /** Vacío: no tiene teléfono */
  phone: phone10.nullish(),
  phoneCountry,
  email: optionalText(120),
  address: optionalText(300),
  notes: optionalText(2000)
})

export async function createClient(req: Request, res: Response): Promise<void> {
  const data = parse(createSchema, req.body)

  // El teléfono identifica al cliente: dos personas pueden llamarse igual
  const existing = data.phone && (await prisma.client.findUnique({ where: { phone: data.phone } }))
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

  const extraOwner = data.phone ? await phoneOwner(prisma, data.phone) : null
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
  /** null: ya no tiene teléfono */
  phone: phone10.nullable().optional(),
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
      // Era uno de sus otros números: el principal de antes no se pierde
      if (owner) await setMainPhone(tx, current, data.phone)
    }
    if (data.phone === null && current.phone) {
      if ((await tx.clientPhone.count({ where: { clientId: id } })) > 0)
        throw badRequest('Tiene otros números: haz principal uno de ellos o quítalos primero')
      // Lo que sigue en el taller ya no se avisa a un número que no es suyo
      await tx.serviceNote.updateMany({
        where: { clientId: id, contactPhone: current.phone, status: { in: OPEN_STATUSES } },
        data: { contactPhone: null, contactCountry: null }
      })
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
        summary: `${client.name} (${client.phone ?? 'sin teléfono'})`,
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

async function liveClient(id: string): Promise<{ id: string; name: string; phone: string | null }> {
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
    // No tenía ninguno: este es el principal
    if (!client.phone) await setMainPhone(tx, { ...client, phoneCountry: 'mx' }, data.phone)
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
    await setMainPhone(tx, current, phone.phone)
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

/* ------------------------------------------------------------------ */
/*  Juntar dos fichas de la misma persona                              */
/* ------------------------------------------------------------------ */

const mergeSchema = z.object({ otherId: requiredText('Elige la otra ficha', 60) })

/** Pasa todo lo de la otra ficha a esta, y la otra desaparece. No se puede deshacer. */
export async function mergeClient(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const { otherId } = parse(mergeSchema, req.body)
  if (otherId === id) throw badRequest('Es la misma ficha: elige otra')
  await prisma.$transaction(async (tx) => {
    const keep = await tx.client.findFirst({ where: { id, ...LIVE } })
    const other = await tx.client.findFirst({ where: { id: otherId, ...LIVE } })
    if (!keep || !other) throw notFound('Cliente no encontrado')
    const notes = await tx.serviceNote.count({ where: { clientId: otherId, ...LIVE } })
    await mergeClients(tx, keep, other)
    await audit(
      {
        action: 'client-merge',
        entity: 'client',
        entityId: id,
        summary: `${keep.name} (${keep.phone ?? 'sin teléfono'}) se juntó con ${other.name} (${other.phone ?? 'sin teléfono'}): ${notes === 1 ? '1 nota' : `${notes} notas`}`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.json(await clientWithPhones(id))
}
