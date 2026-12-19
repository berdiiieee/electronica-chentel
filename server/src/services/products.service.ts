import prisma from '../lib/prisma'
import { Prisma } from '@prisma/client'

export function listProducts(filters: { status?: string; q?: string } = {}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {}
  if (filters.status) where.status = filters.status
  if (filters.q) where.description = { contains: filters.q, mode: 'insensitive' }
  return prisma.product.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { parts: true, sales: { orderBy: { soldAt: 'asc' } } }
  })
}

export function getProduct(id: string) {
  return prisma.product.findUnique({
    where: { id },
    include: { parts: true, sales: { orderBy: { soldAt: 'asc' } } }
  })
}

export function createProduct(data: Prisma.ProductUncheckedCreateInput) {
  return prisma.product.create({ data })
}

export function updateProduct(id: string, data: Prisma.ProductUncheckedUpdateInput) {
  return prisma.product.update({ where: { id }, data })
}

export function deleteProduct(id: string) {
  return prisma.product.delete({ where: { id } })
}

export function createSale(productId: string, quantity: number, unitPrice: number) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: productId } })
    if (!product) {
      throw new Error('Producto no encontrado')
    }
    if (quantity > product.quantity) {
      throw new Error('No hay suficiente stock para vender')
    }
    const nextQuantity = product.quantity - quantity
    const sale = await tx.productSale.create({
      data: { productId, quantity, unitPrice }
    })
    const updated = await tx.product.update({
      where: { id: productId },
      data: {
        quantity: nextQuantity,
        salePrice: unitPrice,
        soldAt: nextQuantity === 0 ? new Date() : product.soldAt,
        status: nextQuantity === 0 ? 'sold' : product.status
      },
      include: { parts: true, sales: { orderBy: { soldAt: 'asc' } } }
    })
    return { sale, product: updated }
  })
}

export function sendToParts(
  productId: string,
  units: number,
  reason?: string,
  takenNote?: string
) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: productId } })
    if (!product) {
      throw new Error('Producto no encontrado')
    }
    if (units > product.quantity) {
      throw new Error('No puedes enviar más unidades a partes de las que tienes')
    }
    const nextQuantity = product.quantity - units
    const nextParts = product.partsQuantity + units

    const noteParts: string[] = []
    if (reason && reason.trim()) noteParts.push(`A partes: ${reason.trim()}`)
    if (takenNote && takenNote.trim()) noteParts.push(`Se tomó ${takenNote.trim()} para otra`)
    const newNote = noteParts.join(' | ')
    const notes = newNote
      ? product.notes
        ? `${product.notes}\n${newNote}`
        : newNote
      : product.notes

    if (units > 0) {
      await tx.part.createMany({
        data: Array.from({ length: units }, () => ({
          name: product.description,
          quantity: 1,
          origin: 'from_product',
          sourceProductId: productId,
          purchasePrice: product.purchasePrice,
          reason: reason && reason.trim() ? reason.trim() : null,
          takenNote: takenNote && takenNote.trim() ? takenNote.trim() : null,
          status: 'available'
        }))
      })
    }

    return tx.product.update({
      where: { id: productId },
      data: {
        quantity: nextQuantity,
        partsQuantity: nextParts,
        status: nextQuantity === 0 ? 'scrapped' : product.status,
        notes
      },
      include: { parts: true, sales: { orderBy: { soldAt: 'asc' } } }
    })
  })
}

export async function returnPartsToStock(productId: string, units: number) {
  if (units <= 0) return
  const toReturn = await prisma.part.findMany({
    where: { sourceProductId: productId, origin: 'from_product' },
    orderBy: { createdAt: 'asc' },
    take: units,
    select: { id: true }
  })
  if (toReturn.length === 0) return
  await prisma.part.deleteMany({
    where: { id: { in: toReturn.map((p) => p.id) } }
  })
}