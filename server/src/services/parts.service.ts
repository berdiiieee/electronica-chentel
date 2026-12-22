import prisma from '../lib/prisma'
import { Prisma, type Part } from '@prisma/client'
import { badRequest, notFound } from '../lib/errors'

const LIVE = { deletedAt: null }
const partInclude = {
  sourceProduct: { select: { id: true, description: true, deletedAt: true } }
} satisfies Prisma.PartInclude
export type PartWithProduct = Prisma.PartGetPayload<{ include: typeof partInclude }>

export function listParts(filters: { origin?: string } = {}): Promise<PartWithProduct[]> {
  return prisma.part.findMany({
    where: filters.origin ? { origin: filters.origin, ...LIVE } : LIVE,
    orderBy: { createdAt: 'desc' },
    include: partInclude
  })
}

export function getPart(id: string): Promise<PartWithProduct | null> {
  return prisma.part.findFirst({
    where: { id, ...LIVE },
    include: partInclude
  })
}

export function createPart(data: Prisma.PartUncheckedCreateInput): Promise<Part> {
  return prisma.part.create({ data })
}

export function updatePart(
  id: string,
  data: Prisma.PartUncheckedUpdateInput
): Promise<PartWithProduct> {
  return prisma.part.update({ where: { id }, data, include: partInclude })
}

/** Descuenta piezas usadas; al llegar a 0 la parte queda agotada. */
export function consumePart(id: string, quantity: number): Promise<PartWithProduct> {
  return prisma.$transaction(async (tx) => {
    const part = await tx.part.findFirst({ where: { id, ...LIVE } })
    if (!part) throw notFound('Parte no encontrada')
    if (part.quantity === 0) throw badRequest('Esta parte ya está agotada')
    if (quantity > part.quantity) {
      const left = part.quantity === 1 ? 'queda 1 pieza' : `quedan ${part.quantity} piezas`
      throw badRequest(`Solo ${left}`)
    }
    const next = part.quantity - quantity
    return tx.part.update({
      where: { id },
      data: { quantity: next, status: next > 0 ? 'available' : 'out_of_stock' },
      include: partInclude
    })
  })
}

/** Manda la parte a la Papelera. */
export function deletePart(id: string, device: string): Promise<Part> {
  return prisma.part.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: device } })
}
