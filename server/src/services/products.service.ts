import prisma from '../lib/prisma'
import { Prisma, type Product, type ProductSale } from '@prisma/client'
import { buildSearchText, normalizeText } from '../lib/text'

const LIVE = { deletedAt: null }
const productInclude = {
  parts: { where: LIVE },
  sales: { orderBy: { soldAt: 'asc' as const } }
} satisfies Prisma.ProductInclude

export type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>

export function listProducts(
  filters: { status?: string; q?: string } = {}
): Promise<ProductWithRelations[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = { ...LIVE }
  if (filters.status) where.status = filters.status
  if (filters.q) where.searchText = { contains: normalizeText(filters.q) }
  return prisma.product.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: productInclude
  })
}

export function getProduct(id: string): Promise<ProductWithRelations | null> {
  return prisma.product.findFirst({
    where: { id, ...LIVE },
    include: productInclude
  })
}

export function createProduct(data: Prisma.ProductUncheckedCreateInput): Promise<Product> {
  return prisma.product.create({
    data: { ...data, searchText: buildSearchText(data.description, data.notes) }
  })
}

export function updateProduct(
  id: string,
  data: Prisma.ProductUncheckedUpdateInput
): Promise<Product> {
  const searchText =
    typeof data.description === 'string' ? buildSearchText(data.description) : undefined
  return prisma.product.update({ where: { id }, data: { ...data, searchText } })
}

/** Manda el producto a la Papelera (sus partes se quedan en el inventario). */
export function deleteProduct(id: string, device: string): Promise<Product> {
  return prisma.product.update({
    where: { id },
    data: { deletedAt: new Date(), deletedBy: device }
  })
}

export function createSale(
  productId: string,
  quantity: number,
  unitPrice: number
): Promise<{ sale: ProductSale; product: ProductWithRelations }> {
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
      include: productInclude
    })
    return { sale, product: updated }
  })
}

export function sendToParts(
  productId: string,
  units: number,
  reason?: string,
  takenNote?: string
): Promise<ProductWithRelations> {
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
      include: productInclude
    })
  })
}

export async function returnPartsToStock(productId: string, units: number): Promise<void> {
  if (units <= 0) return
  const toReturn = await prisma.part.findMany({
    where: { sourceProductId: productId, origin: 'from_product', ...LIVE },
    orderBy: { createdAt: 'asc' },
    take: units,
    select: { id: true }
  })
  if (toReturn.length === 0) return
  await prisma.part.deleteMany({
    where: { id: { in: toReturn.map((p) => p.id) } }
  })
}
