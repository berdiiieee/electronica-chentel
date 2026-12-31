import prisma from '../lib/prisma'
import { Prisma, type Product } from '@prisma/client'
import { badRequest, notFound } from '../lib/errors'
import { buildSearchText, searchWords } from '../lib/text'

const LIVE = { deletedAt: null }
const productInclude = {
  parts: { where: LIVE },
  sales: { orderBy: { soldAt: 'asc' as const } }
} satisfies Prisma.ProductInclude

export type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>

/** Estados que se cambian a mano; "Vendido" y "Para partes" solo salen de sus acciones. */
export const MANUAL_STATUSES = ['in_progress', 'for_sale'] as const

/** Partes de este producto que siguen en el inventario (las que se pueden regresar). */
const returnablePartsWhere = (productId: string): Prisma.PartWhereInput => ({
  sourceProductId: productId,
  origin: 'from_product',
  status: 'available',
  quantity: { gt: 0 },
  ...LIVE
})

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`
const left = (n: number): string =>
  n === 1 ? 'Solo te queda 1 unidad' : `Solo te quedan ${n} unidades`

export function listProducts(
  filters: { status?: string; q?: string } = {}
): Promise<ProductWithRelations[]> {
  const where: Prisma.ProductWhereInput = { ...LIVE }
  if (filters.status) where.status = filters.status
  if (filters.q)
    where.AND = searchWords(filters.q).map((word) => ({ searchText: { contains: word } }))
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

/**
 * Cambia solo los datos que se mandan (descripción, precios, notas…).
 * La cantidad y el estado "Vendido"/"Para partes" nunca cambian aquí.
 */
export async function updateProduct(
  id: string,
  data: Prisma.ProductUncheckedUpdateInput
): Promise<ProductWithRelations> {
  const current = await prisma.product.findFirst({ where: { id, ...LIVE } })
  if (!current) throw notFound('Producto no encontrado')
  const description = typeof data.description === 'string' ? data.description : current.description
  const notes = data.notes === undefined ? current.notes : (data.notes as string | null)
  return prisma.product.update({
    where: { id },
    data: { ...data, searchText: buildSearchText(description, notes) },
    include: productInclude
  })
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
  unitPrice: number,
  soldAt: Date = new Date()
): Promise<ProductWithRelations> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({ where: { id: productId, ...LIVE } })
    if (!product) throw notFound('Producto no encontrado')
    if (product.quantity === 0) throw badRequest('Este producto ya no tiene unidades para vender')
    if (quantity > product.quantity) {
      throw badRequest(left(product.quantity))
    }
    const nextQuantity = product.quantity - quantity
    await tx.productSale.create({ data: { productId, quantity, unitPrice, soldAt } })
    return tx.product.update({
      where: { id: productId },
      data: {
        quantity: nextQuantity,
        salePrice: unitPrice,
        soldAt: nextQuantity === 0 ? soldAt : product.soldAt,
        status: nextQuantity === 0 ? 'sold' : product.status
      },
      include: productInclude
    })
  })
}

/**
 * "Regresar a la venta": se anotó mal o el cliente lo devolvió. Las unidades vuelven a la existencia
 * y se quitan de la venta, así que dejan de contar el día en que se vendieron.
 */
export function undoSale(
  productId: string,
  saleId: string,
  units?: number
): Promise<{ product: ProductWithRelations; units: number; unitPrice: number }> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({ where: { id: productId, ...LIVE } })
    if (!product) throw notFound('Producto no encontrado')
    const sale = await tx.productSale.findFirst({ where: { id: saleId, productId } })
    if (!sale) throw notFound('Esa venta ya no está')
    const back = units ?? sale.quantity
    if (back > sale.quantity)
      throw badRequest(`En esa venta solo hubo ${plural(sale.quantity, 'unidad', 'unidades')}`)
    if (back === sale.quantity) await tx.productSale.delete({ where: { id: saleId } })
    else
      await tx.productSale.update({
        where: { id: saleId },
        data: { quantity: { decrement: back } }
      })
    // El precio y la fecha son los de la última venta que queda
    const last = await tx.productSale.findFirst({
      where: { productId },
      orderBy: { soldAt: 'desc' }
    })
    const updated = await tx.product.update({
      where: { id: productId },
      data: {
        quantity: { increment: back },
        salePrice: last?.unitPrice ?? null,
        soldAt: last?.soldAt ?? null,
        // Si todavía quedaban unidades, sigue como estaba
        status: product.quantity === 0 ? 'for_sale' : undefined
      },
      include: productInclude
    })
    return { product: updated, units: back, unitPrice: Number(sale.unitPrice) }
  })
}

export function sendToParts(
  productId: string,
  units: number,
  reason?: string | null,
  takenNote?: string | null
): Promise<ProductWithRelations> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({ where: { id: productId, ...LIVE } })
    if (!product) throw notFound('Producto no encontrado')
    if (product.quantity === 0) throw badRequest('Este producto ya no tiene unidades')
    if (units > product.quantity) {
      throw badRequest(left(product.quantity))
    }
    const nextQuantity = product.quantity - units

    const noteParts: string[] = []
    if (reason) noteParts.push(`A partes: ${reason}`)
    if (takenNote) noteParts.push(`Se tomó ${takenNote} para otra`)
    const newNote = noteParts.join(' | ')
    const notes = [product.notes, newNote].filter(Boolean).join('\n') || null

    await tx.part.createMany({
      data: Array.from({ length: units }, () => ({
        name: product.description,
        quantity: 1,
        origin: 'from_product',
        sourceProductId: productId,
        purchasePrice: product.purchasePrice,
        reason: reason || null,
        takenNote: takenNote || null,
        status: 'available'
      }))
    })

    return tx.product.update({
      where: { id: productId },
      data: {
        quantity: nextQuantity,
        partsQuantity: product.partsQuantity + units,
        status: nextQuantity === 0 ? 'scrapped' : product.status,
        notes
      },
      include: productInclude
    })
  })
}

/**
 * "Regresar de partes": se arregló una unidad que estaba en partes.
 * Saca esas partes del inventario y la unidad vuelve a estar en venta.
 */
export function returnFromParts(
  productId: string,
  units: number,
  extra: { workDone?: string | null; extraPartsCost?: number | null } = {}
): Promise<ProductWithRelations> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({ where: { id: productId, ...LIVE } })
    if (!product) throw notFound('Producto no encontrado')
    const parts = await tx.part.findMany({
      where: returnablePartsWhere(productId),
      orderBy: { createdAt: 'asc' },
      take: units,
      select: { id: true }
    })
    const max = Math.min(parts.length, product.partsQuantity)
    if (max === 0) {
      throw badRequest(
        product.partsQuantity > 0
          ? 'Las partes de este producto ya se usaron; no hay unidades para regresar'
          : 'Este producto no tiene unidades en partes'
      )
    }
    if (units > max) {
      throw badRequest(`Solo puedes regresar ${plural(max, 'unidad', 'unidades')}`)
    }
    await tx.part.deleteMany({ where: { id: { in: parts.map((p) => p.id) } } })
    return tx.product.update({
      where: { id: productId },
      data: {
        quantity: product.quantity + units,
        partsQuantity: product.partsQuantity - units,
        status: 'for_sale',
        workDone: extra.workDone === undefined ? undefined : extra.workDone,
        partsCost: extra.extraPartsCost
          ? new Prisma.Decimal(product.partsCost).add(extra.extraPartsCost)
          : undefined
      },
      include: productInclude
    })
  })
}
