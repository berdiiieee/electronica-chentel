import prisma from '../lib/prisma'
import { Prisma, type Part } from '@prisma/client'

const LIVE = { deletedAt: null }
const partInclude = {
  sourceProduct: { select: { id: true, description: true } }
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

export function updatePart(id: string, data: Prisma.PartUncheckedUpdateInput): Promise<Part> {
  return prisma.part.update({ where: { id }, data })
}

/** Manda la parte a la Papelera. */
export function deletePart(id: string, device: string): Promise<Part> {
  return prisma.part.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: device } })
}
