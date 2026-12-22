import { Request, Response } from 'express'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  createSale,
  sendToParts,
  returnPartsToStock
} from '../services/products.service'

function toOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  return Number(value)
}

function toInt(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

export async function listProductsHandler(req: Request, res: Response): Promise<void> {
  const status = req.query.status as string | undefined
  const q = req.query.q as string | undefined
  const products = await listProducts({ status, q })
  res.json(products)
}

export async function getProductHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string

  const product = await getProduct(id)
  if (!product) {
    res.status(404).json({ error: 'Producto no encontrado' })
    return
  }

  res.json(product)
}

export async function createProductHandler(req: Request, res: Response): Promise<void> {
  const {
    description,
    detailsOnPurchase,
    workDone,
    purchasePrice,
    expectedPrice,
    minPrice,
    status,
    quantity,
    totalPrice
  } = req.body

  if (!description) {
    res.status(400).json({ error: 'La descripción es obligatoria' })
    return
  }

  const qty = toInt(quantity, 1)

  let purchasePriceNum: number
  if (totalPrice !== undefined && totalPrice !== null && totalPrice !== '') {
    const totalNum = Number(totalPrice)
    if (isNaN(totalNum) || totalNum < 0) {
      res.status(400).json({ error: 'El costo total debe ser un número válido' })
      return
    }
    purchasePriceNum = qty > 1 ? Math.round((totalNum / qty) * 100) / 100 : totalNum
  } else {
    const pp = Number(purchasePrice)
    if (
      purchasePrice === undefined ||
      purchasePrice === null ||
      purchasePrice === '' ||
      isNaN(pp) ||
      pp < 0
    ) {
      res
        .status(400)
        .json({ error: 'El precio de compra es obligatorio y debe ser un número válido' })
      return
    }
    purchasePriceNum = pp
  }

  if (status && !['in_progress', 'for_sale', 'sold', 'scrapped'].includes(status)) {
    res.status(400).json({ error: 'Estado inválido' })
    return
  }

  const product = await createProduct({
    description,
    detailsOnPurchase: detailsOnPurchase || undefined,
    workDone: workDone || undefined,
    purchasePrice: purchasePriceNum,
    expectedPrice: toOptionalNumber(expectedPrice),
    minPrice: toOptionalNumber(minPrice),
    status: status || 'in_progress',
    quantity: qty,
    originalQuantity: qty,
    partsQuantity: 0,
    partsCost: 0
  })

  res.status(201).json(product)
}

export async function updateProductHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const {
    description,
    detailsOnPurchase,
    workDone,
    purchasePrice,
    expectedPrice,
    minPrice,
    salePrice,
    status,
    soldAt,
    quantity,
    partsCost,
    notes
  } = req.body

  const existing = await getProduct(id)
  if (!existing) {
    res.status(404).json({ error: 'Producto no encontrado' })
    return
  }

  if (description !== undefined && !description) {
    res.status(400).json({ error: 'La descripción es obligatoria' })
    return
  }

  if (purchasePrice !== undefined && purchasePrice !== null && purchasePrice !== '') {
    const purchasePriceNum = Number(purchasePrice)
    if (isNaN(purchasePriceNum) || purchasePriceNum < 0) {
      res.status(400).json({ error: 'El precio de compra debe ser un número válido' })
      return
    }
  }

  if (salePrice !== undefined && salePrice !== null && salePrice !== '') {
    const salePriceNum = Number(salePrice)
    if (isNaN(salePriceNum) || salePriceNum < 0) {
      res.status(400).json({ error: 'El precio de venta debe ser un número válido' })
      return
    }
  }

  if (status && !['in_progress', 'for_sale', 'sold', 'scrapped'].includes(status)) {
    res.status(400).json({ error: 'Estado inválido' })
    return
  }

  let nextPartsQuantity: number | undefined
  let effectiveQuantity: number | undefined
  if (quantity !== undefined && quantity !== null && quantity !== '') {
    const qtyNum = Number(quantity)
    if (isNaN(qtyNum) || qtyNum < 0) {
      res.status(400).json({ error: 'La cantidad debe ser un número válido' })
      return
    }
    const qty = Math.floor(qtyNum)
    effectiveQuantity = qty
    // Si sube la cantidad, regresa unidades desde partes a stock (una reparación)
    if (qty > existing.quantity) {
      const restored = qty - existing.quantity
      nextPartsQuantity = Math.max(0, existing.partsQuantity - restored)
      await returnPartsToStock(id, restored)
    }
  }

  // Al pasar a "Vendido" la existencia siempre queda en 0
  const finalStatus = status || existing.status
  if (finalStatus === 'sold' && existing.status !== 'sold') {
    effectiveQuantity = 0
  }

  const product = await updateProduct(id, {
    description: description || undefined,
    detailsOnPurchase:
      detailsOnPurchase === undefined ? existing.detailsOnPurchase : detailsOnPurchase,
    workDone: workDone === undefined ? existing.workDone : workDone,
    purchasePrice:
      purchasePrice === undefined || purchasePrice === null || purchasePrice === ''
        ? existing.purchasePrice
        : Number(purchasePrice),
    expectedPrice: toOptionalNumber(expectedPrice),
    minPrice: toOptionalNumber(minPrice),
    salePrice:
      salePrice === undefined || salePrice === null || salePrice === ''
        ? existing.salePrice
        : Number(salePrice),
    status: status || undefined,
    soldAt: soldAt === undefined ? existing.soldAt : soldAt ? new Date(soldAt) : null,
    quantity: effectiveQuantity,
    partsQuantity: nextPartsQuantity,
    partsCost:
      partsCost === undefined || partsCost === null || partsCost === ''
        ? undefined
        : Number(partsCost),
    notes: notes === undefined ? existing.notes : notes
  })

  res.json(product)
}

export async function deleteProductHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string

  const existing = await getProduct(id)
  if (!existing) {
    res.status(404).json({ error: 'Producto no encontrado' })
    return
  }

  const device = deviceOf(req)
  await deleteProduct(id, device)
  await audit({
    action: 'delete',
    entity: 'product',
    entityId: id,
    summary: existing.description,
    device
  })
  res.json({ deleted: true })
}

export async function sellProductHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const quantity = Number(req.body.quantity ?? 1)
  const unitPrice = Number(req.body.unitPrice)

  const existing = await getProduct(id)
  if (!existing) {
    res.status(404).json({ error: 'Producto no encontrado' })
    return
  }

  if (isNaN(quantity) || quantity <= 0 || !Number.isInteger(quantity)) {
    res.status(400).json({ error: 'La cantidad a vender debe ser un número entero mayor a 0' })
    return
  }
  if (quantity > existing.quantity) {
    res.status(400).json({ error: `Solo tienes ${existing.quantity} unidad(es) en stock` })
    return
  }
  if (isNaN(unitPrice) || unitPrice < 0) {
    res.status(400).json({ error: 'El precio de venta debe ser un número válido' })
    return
  }

  try {
    const result = await createSale(id, quantity, Math.round(unitPrice * 100) / 100)
    res.json(result.product)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error al vender' })
  }
}

export async function sendToPartsHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const units = Number(req.body.units ?? 1)
  const reason = typeof req.body.reason === 'string' ? req.body.reason : undefined
  const takenNote = typeof req.body.takenNote === 'string' ? req.body.takenNote : undefined

  const existing = await getProduct(id)
  if (!existing) {
    res.status(404).json({ error: 'Producto no encontrado' })
    return
  }

  if (isNaN(units) || units <= 0 || !Number.isInteger(units)) {
    res.status(400).json({ error: 'Las unidades a enviar deben ser un número entero mayor a 0' })
    return
  }
  if (units > existing.quantity) {
    res.status(400).json({ error: `Solo tienes ${existing.quantity} unidad(es) en stock` })
    return
  }

  const product = await sendToParts(id, units, reason, takenNote)
  res.json({ message: 'Unidades enviadas a partes', product })
}
