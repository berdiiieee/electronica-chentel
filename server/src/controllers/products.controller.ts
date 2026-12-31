import { Request, Response } from 'express'
import { z } from 'zod'
import { badRequest, notFound } from '../lib/errors'
import { parse, optionalText, requiredText, optionalMoney } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  createSale,
  undoSale,
  sendToParts,
  returnFromParts,
  MANUAL_STATUSES
} from '../services/products.service'

const PRODUCT_STATUSES = ['in_progress', 'for_sale', 'sold', 'scrapped'] as const

/** Número entero de unidades (acepta "3" o 3). */
const units = (message: string, max = 1000): z.ZodType<number, z.ZodTypeDef, unknown> =>
  z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
    if (v === null || v === undefined || v === '') return 1
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1 || n > max) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message })
      return z.NEVER
    }
    return n
  })

/** Dinero obligatorio. */
const requiredMoney = (message: string): z.ZodType<number, z.ZodTypeDef, unknown> =>
  optionalMoney.transform((v, ctx) => {
    if (v === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message })
      return z.NEVER
    }
    return v
  })

const money = (n: number | { toString(): string } | null | undefined): string =>
  n === null || n === undefined ? '—' : `$${Number(n).toFixed(2)}`

const listQuery = z.object({
  status: z.enum(PRODUCT_STATUSES, { message: 'Estado inválido' }).optional(),
  q: z.string().trim().max(200).optional()
})

export async function listProductsHandler(req: Request, res: Response): Promise<void> {
  const query = parse(listQuery, req.query)
  res.json(await listProducts({ status: query.status, q: query.q || undefined }))
}

export async function getProductHandler(req: Request, res: Response): Promise<void> {
  const product = await getProduct(req.params.id as string)
  if (!product) throw notFound('Producto no encontrado')
  res.json(product)
}

/** Datos para la etiqueta de laptop / PC: ninguno es obligatorio */
const specFields = {
  shortName: optionalText(60).optional(),
  cpu: optionalText(40).optional(),
  ram: optionalText(30).optional(),
  storage: optionalText(30).optional(),
  os: optionalText(30).optional()
}

type Specs = { [K in keyof typeof specFields]?: string | null }
const specsOf = (d: Specs): Specs => ({
  shortName: d.shortName,
  cpu: d.cpu,
  ram: d.ram,
  storage: d.storage,
  os: d.os
})

const createSchema = z.object({
  description: requiredText('Escribe qué es el producto', 300),
  ...specFields,
  detailsOnPurchase: optionalText(1000),
  workDone: optionalText(2000),
  quantity: units('La cantidad debe ser un número entero de 1 a 1000'),
  /** Costo de cada unidad */
  purchasePrice: optionalMoney,
  /** O el costo de todo el lote (se reparte entre las unidades) */
  totalPrice: optionalMoney,
  expectedPrice: optionalMoney,
  minPrice: optionalMoney,
  status: z.enum(MANUAL_STATUSES, { message: 'Estado inválido' }).default('in_progress')
})

export async function createProductHandler(req: Request, res: Response): Promise<void> {
  const data = parse(createSchema, req.body)
  let purchasePrice: number
  if (data.totalPrice !== null) {
    purchasePrice = Math.round((data.totalPrice / data.quantity) * 100) / 100
  } else if (data.purchasePrice !== null) {
    purchasePrice = data.purchasePrice
  } else {
    throw badRequest('Escribe cuánto te costó')
  }

  const product = await createProduct({
    description: data.description,
    detailsOnPurchase: data.detailsOnPurchase,
    workDone: data.workDone,
    ...specsOf(data),
    purchasePrice,
    expectedPrice: data.expectedPrice,
    minPrice: data.minPrice,
    status: data.status,
    quantity: data.quantity,
    originalQuantity: data.quantity,
    partsQuantity: 0,
    partsCost: 0
  })
  res.status(201).json(await getProduct(product.id))
}

/** Lo que no se edita con "Editar": va por sus botones. */
const LOCKED_FIELDS = ['quantity', 'originalQuantity', 'partsQuantity', 'salePrice', 'soldAt']

const updateSchema = z.object({
  description: requiredText('Escribe qué es el producto', 300).optional(),
  ...specFields,
  detailsOnPurchase: optionalText(1000).optional(),
  workDone: optionalText(2000).optional(),
  notes: optionalText(2000).optional(),
  purchasePrice: requiredMoney('Escribe cuánto te costó').optional(),
  expectedPrice: optionalMoney.optional(),
  minPrice: optionalMoney.optional(),
  partsCost: optionalMoney.optional(),
  status: z
    .enum(MANUAL_STATUSES, {
      message: 'Para vender o mandar a partes usa sus botones'
    })
    .optional()
})

export async function updateProductHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const body = (req.body ?? {}) as Record<string, unknown>
  if (LOCKED_FIELDS.some((f) => f in body)) {
    throw badRequest('La cantidad cambia con Vender, Mandar a partes o Regresar de partes')
  }
  const data = parse(updateSchema, body)

  const existing = await getProduct(id)
  if (!existing) throw notFound('Producto no encontrado')

  if (data.status && data.status !== existing.status) {
    if (existing.status === 'sold') throw badRequest('Este producto ya se vendió')
    if (existing.status === 'scrapped') {
      throw badRequest('Este producto está en partes: usa "Regresar de partes"')
    }
  }

  const product = await updateProduct(id, {
    description: data.description,
    detailsOnPurchase: data.detailsOnPurchase,
    workDone: data.workDone,
    ...specsOf(data),
    notes: data.notes,
    purchasePrice: data.purchasePrice,
    expectedPrice: data.expectedPrice,
    minPrice: data.minPrice,
    partsCost: data.partsCost === null ? 0 : data.partsCost,
    status: data.status
  })

  if (data.status && data.status !== existing.status) {
    await audit({
      action: 'status',
      entity: 'product',
      entityId: id,
      summary: `${product.description}: ${data.status === 'for_sale' ? 'en venta' : 'en proceso'}`,
      device: deviceOf(req)
    })
  }
  res.json(product)
}

export async function deleteProductHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const existing = await getProduct(id)
  if (!existing) throw notFound('Producto no encontrado')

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

const sellSchema = z.object({
  quantity: units('La cantidad a vender debe ser un número entero mayor a 0'),
  unitPrice: requiredMoney('Escribe en cuánto lo vendiste'),
  /** Fecha de la venta (por si la anotan después); hoy si no viene */
  soldAt: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return new Date()
      // "2026-12-20" se toma como mediodía de ese día (sin brincos por zona horaria)
      const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00` : v)
      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'La fecha de venta no es válida' })
        return z.NEVER
      }
      if (date.getTime() > Date.now() + 24 * 3600 * 1000) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'La fecha de venta no puede ser futura'
        })
        return z.NEVER
      }
      return date
    })
})

export async function sellProductHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const data = parse(sellSchema, req.body)
  const product = await createSale(id, data.quantity, data.unitPrice, data.soldAt)
  await audit({
    action: 'sell',
    entity: 'product',
    entityId: id,
    summary: `${product.description}: vendió ${data.quantity} a ${money(data.unitPrice)}`,
    device: deviceOf(req)
  })
  res.json(product)
}

const undoSaleSchema = z.object({
  /** Cuántas regresan; todas las de esa venta si no viene */
  quantity: z.coerce
    .number({ invalid_type_error: 'Escribe cuántas regresan' })
    .int('Escribe cuántas regresan')
    .min(1, 'Escribe cuántas regresan')
    .optional()
})

/** Regresar una venta (o parte de ella) a la existencia. */
export async function undoSaleHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const { quantity } = parse(undoSaleSchema, req.body ?? {})
  const { product, units, unitPrice } = await undoSale(id, req.params.saleId as string, quantity)
  await audit({
    action: 'undo-sale',
    entity: 'product',
    entityId: id,
    summary: `${product.description}: regresó a la venta ${units} de ${money(unitPrice)}`,
    device: deviceOf(req)
  })
  res.json(product)
}

const toPartsSchema = z.object({
  units: units('Las unidades deben ser un número entero mayor a 0'),
  reason: optionalText(300),
  takenNote: optionalText(300)
})

export async function sendToPartsHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const data = parse(toPartsSchema, req.body)
  const product = await sendToParts(id, data.units, data.reason, data.takenNote)
  await audit({
    action: 'to-parts',
    entity: 'product',
    entityId: id,
    summary: `${product.description}: ${data.units} a partes`,
    device: deviceOf(req)
  })
  res.json({ message: 'Unidades enviadas a partes', product })
}

const fromPartsSchema = z.object({
  units: units('Las unidades deben ser un número entero mayor a 0'),
  /** Qué se le hizo para arreglarlo (reemplaza "Trabajo hecho" si viene) */
  workDone: optionalText(2000).optional(),
  /** Lo que se gastó en refacciones para arreglarlo (se suma) */
  extraPartsCost: optionalMoney
})

export async function returnFromPartsHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const data = parse(fromPartsSchema, req.body)
  const product = await returnFromParts(id, data.units, {
    workDone: data.workDone,
    extraPartsCost: data.extraPartsCost
  })
  await audit({
    action: 'from-parts',
    entity: 'product',
    entityId: id,
    summary: `${product.description}: ${data.units} regresó de partes`,
    device: deviceOf(req)
  })
  res.json(product)
}
