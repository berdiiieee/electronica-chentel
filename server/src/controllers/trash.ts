import { Request, Response } from 'express'
import prisma from '../lib/prisma'
import { nameOf } from '../lib/client-names'
import { badRequest, notFound } from '../lib/errors'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { listRemoved, restoreRemoved } from '../services/removed-items'

const DELETED = { deletedAt: { not: null } }

/** Todo lo que está en la Papelera, lo más reciente primero. */
export async function listTrash(_req: Request, res: Response): Promise<void> {
  const [notes, clients, products, parts, items] = await Promise.all([
    prisma.serviceNote.findMany({
      where: DELETED,
      orderBy: { deletedAt: 'desc' },
      select: {
        id: true,
        ticketNumber: true,
        clientName: true,
        items: {
          orderBy: { position: 'asc' },
          select: { letter: true, deviceType: true, brand: true, model: true, defect: true }
        },
        deletedAt: true,
        deletedBy: true,
        client: { select: { name: true } }
      }
    }),
    prisma.client.findMany({
      where: DELETED,
      orderBy: { deletedAt: 'desc' },
      select: { id: true, name: true, phone: true, deletedAt: true, deletedBy: true }
    }),
    prisma.product.findMany({
      where: DELETED,
      orderBy: { deletedAt: 'desc' },
      select: { id: true, description: true, deletedAt: true, deletedBy: true }
    }),
    prisma.part.findMany({
      where: DELETED,
      orderBy: { deletedAt: 'desc' },
      select: { id: true, name: true, quantity: true, deletedAt: true, deletedBy: true }
    }),
    listRemoved(prisma)
  ])
  const cutoff = purgeCutoff().getTime()
  const purgeable = [...notes, ...clients, ...products, ...parts, ...items].filter(
    (r) => r.deletedAt && r.deletedAt.getTime() < cutoff
  ).length
  res.json({ notes, clients, products, parts, items, purgeable, purgeAfterDays: PURGE_AFTER_DAYS })
}

const RESTORE = { deletedAt: null, deletedBy: null }

export async function restoreFromTrash(req: Request, res: Response): Promise<void> {
  const type = String(req.params.type)
  const id = String(req.params.id)
  const device = deviceOf(req)
  let summary: string

  switch (type) {
    case 'note': {
      const note = await prisma.serviceNote.findFirst({
        where: { id, ...DELETED },
        include: { client: true }
      })
      if (!note) throw notFound('Esa nota ya no está en la Papelera')
      await prisma.$transaction(async (tx) => {
        // Si su cliente también se borró, se recupera con ella
        if (note.client.deletedAt)
          await tx.client.update({ where: { id: note.clientId }, data: RESTORE })
        await tx.serviceNote.update({ where: { id }, data: RESTORE })
      })
      summary = `${note.ticketNumber} (${nameOf(note)})`
      break
    }
    case 'client': {
      const client = await prisma.client.findFirst({ where: { id, ...DELETED } })
      if (!client) throw notFound('Ese cliente ya no está en la Papelera')
      await prisma.client.update({ where: { id }, data: RESTORE })
      summary = client.name
      break
    }
    case 'product': {
      const product = await prisma.product.findFirst({ where: { id, ...DELETED } })
      if (!product) throw notFound('Ese producto ya no está en la Papelera')
      await prisma.product.update({ where: { id }, data: RESTORE })
      summary = product.description
      break
    }
    case 'part': {
      const part = await prisma.part.findFirst({ where: { id, ...DELETED } })
      if (!part) throw notFound('Esa parte ya no está en la Papelera')
      await prisma.part.update({ where: { id }, data: RESTORE })
      summary = part.name
      break
    }
    case 'item':
      summary = await prisma.$transaction((tx) => restoreRemoved(tx, id))
      break
    default:
      throw badRequest('Tipo inválido')
  }

  await audit({ action: 'restore', entity: type, entityId: id, summary, device })
  res.json({ restored: true })
}

/** Vaciar la Papelera borra para siempre solo lo que lleva más de 30 días ahí. */
export const PURGE_AFTER_DAYS = 30

function purgeCutoff(): Date {
  return new Date(Date.now() - PURGE_AFTER_DAYS * 24 * 60 * 60_000)
}

export async function emptyTrash(req: Request, res: Response): Promise<void> {
  const old = { deletedAt: { lt: purgeCutoff() } }
  const result = await prisma.$transaction(async (tx) => {
    // Primero las notas: un cliente solo se puede borrar si ya no tiene notas
    const notes = await tx.serviceNote.deleteMany({ where: old })
    const clients = await tx.client.deleteMany({
      where: { ...old, serviceNotes: { none: {} } }
    })
    const products = await tx.product.deleteMany({ where: old })
    const parts = await tx.part.deleteMany({ where: old })
    const items = await tx.removedItem.deleteMany({ where: { ...old, note: { deletedAt: null } } })
    return {
      notes: notes.count,
      clients: clients.count,
      products: products.count,
      parts: parts.count,
      items: items.count
    }
  })
  const total = result.notes + result.clients + result.products + result.parts + result.items
  await audit({
    action: 'trash-empty',
    entity: 'trash',
    summary: `Se vació la Papelera: ${result.notes} notas, ${result.clients} clientes, ${result.products} productos, ${result.parts} partes, ${result.items} aparatos`,
    device: deviceOf(req)
  })
  res.json({ ...result, total })
}
