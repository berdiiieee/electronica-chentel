import { Request, Response } from 'express'
import prisma from '../lib/prisma'
import { badRequest, notFound } from '../lib/errors'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'

const DELETED = { deletedAt: { not: null } }

/** Todo lo que está en la Papelera, lo más reciente primero. */
export async function listTrash(_req: Request, res: Response): Promise<void> {
  const [notes, clients, products, parts] = await Promise.all([
    prisma.serviceNote.findMany({
      where: DELETED,
      orderBy: { deletedAt: 'desc' },
      select: {
        id: true,
        ticketNumber: true,
        deviceType: true,
        brand: true,
        model: true,
        defect: true,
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
    })
  ])
  res.json({ notes, clients, products, parts })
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
      summary = `${note.ticketNumber} (${note.client.name})`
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
    default:
      throw badRequest('Tipo inválido')
  }

  await audit({ action: 'restore', entity: type, entityId: id, summary, device })
  res.json({ restored: true })
}
