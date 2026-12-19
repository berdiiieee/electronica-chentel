import prisma from '../lib/prisma'
import { Prisma } from '@prisma/client'

export function listParts(filters: { origin?: string } = {}) {
  return prisma.part.findMany({
    where: filters.origin ? { origin: filters.origin } : undefined,
    orderBy: { createdAt: 'desc' },
    include: { sourceProduct: { select: { id: true, description: true } } }
  })
}

export function getPart(id: string) {
  return prisma.part.findUnique({
    where: { id },
    include: { sourceProduct: { select: { id: true, description: true } } }
  })
}

export function createPart(data: Prisma.PartUncheckedCreateInput) {
  return prisma.part.create({ data })
}

export function updatePart(id: string, data: Prisma.PartUncheckedUpdateInput) {
  return prisma.part.update({ where: { id }, data })
}

export function deletePart(id: string) {
  return prisma.part.delete({ where: { id } })
}