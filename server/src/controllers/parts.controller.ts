import { Request, Response } from 'express'
import { z } from 'zod'
import { badRequest, notFound } from '../lib/errors'
import { parse, optionalMoney, requiredText } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import {
  listParts,
  getPart,
  createPart,
  updatePart,
  deletePart,
  consumeParts,
  findItemByCode,
  undoPartUses
} from '../services/parts.service'

/** Número entero de piezas (acepta "3" o 3). */
const pieces = (message: string, min: number): z.ZodType<number, z.ZodTypeDef, unknown> =>
  z.unknown().transform((v, ctx) => {
    const n = typeof v === 'number' || (typeof v === 'string' && v !== '') ? Number(v) : Number.NaN
    if (!Number.isInteger(n) || n < min || n > 10000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message })
      return z.NEVER
    }
    return n
  })

/** "Agotada" sale de la cantidad: así nunca hay una parte "disponible" con 0 piezas. */
const statusFor = (quantity: number): 'available' | 'out_of_stock' =>
  quantity > 0 ? 'available' : 'out_of_stock'

const listQuery = z.object({
  origin: z.enum(['purchased', 'from_product'], { message: 'Origen inválido' }).optional()
})

export async function listPartsHandler(req: Request, res: Response): Promise<void> {
  const query = parse(listQuery, req.query)
  res.json(await listParts({ origin: query.origin }))
}

export async function getPartHandler(req: Request, res: Response): Promise<void> {
  const part = await getPart(req.params.id as string)
  if (!part) throw notFound('Parte no encontrada')
  res.json(part)
}

const createSchema = z.object({
  name: requiredText('Escribe el nombre de la parte', 200),
  quantity: pieces('La cantidad debe ser un número entero mayor a 0', 1).default(1),
  purchasePrice: optionalMoney
})

/** Las partes nuevas a mano son compradas; las "de un producto" salen de "Mandar a partes". */
export async function createPartHandler(req: Request, res: Response): Promise<void> {
  const data = parse(createSchema, req.body)
  const part = await createPart({
    name: data.name,
    quantity: data.quantity,
    origin: 'purchased',
    purchasePrice: data.purchasePrice,
    status: 'available'
  })
  res.status(201).json(await getPart(part.id))
}

const updateSchema = z.object({
  name: requiredText('Escribe el nombre de la parte', 200).optional(),
  quantity: pieces('La cantidad debe ser un número entero (0 o más)', 0).optional(),
  purchasePrice: optionalMoney.optional()
})

export async function updatePartHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const data = parse(updateSchema, req.body)
  const existing = await getPart(id)
  if (!existing) throw notFound('Parte no encontrada')
  if (existing.origin === 'from_product' && data.name && data.name !== existing.name) {
    throw badRequest('Esta parte salió de un producto: su nombre no se cambia')
  }

  const part = await updatePart(id, {
    name: data.name,
    quantity: data.quantity,
    purchasePrice: data.purchasePrice,
    status: data.quantity === undefined ? undefined : statusFor(data.quantity)
  })
  res.json(part)
}

const useSchema = z.object({
  quantity: pieces('La cantidad debe ser un número entero mayor a 0', 1).default(1)
})

/** "Usé 1" de una sola compra (versiones anteriores de la pantalla). También queda en el historial. */
export async function consumePartHandler(req: Request, res: Response): Promise<void> {
  const data = parse(useSchema, req.body)
  const { parts } = await consumeParts({
    partIds: [req.params.id as string],
    quantity: data.quantity,
    noteItemId: null,
    device: deviceOf(req)
  })
  res.json(parts[0])
}

const consumeSchema = z.object({
  /** Las compras de esa parte, en el orden en que se descuentan */
  partIds: z.array(z.string()).min(1, 'Falta la parte').max(200),
  quantity: pieces('La cantidad debe ser un número entero mayor a 0', 1),
  /** Opcional: en qué equipo se usó ("1012" o "1012-B") */
  noteCode: z.string().trim().max(20).optional()
})

/** "Usé…": varias piezas a la vez y, si se dice, en qué equipo. */
export async function consumePartsHandler(req: Request, res: Response): Promise<void> {
  const data = parse(consumeSchema, req.body)
  const item = data.noteCode ? await findItemByCode(data.noteCode) : null
  const result = await consumeParts({
    partIds: data.partIds,
    quantity: data.quantity,
    noteItemId: item?.id ?? null,
    device: deviceOf(req)
  })
  res.json({ ...result, noteCode: item?.code ?? null })
}

const undoSchema = z.object({ useIds: z.array(z.string()).min(1).max(200) })

/** Deshace un "Usé…": las piezas regresan. */
export async function undoUsesHandler(req: Request, res: Response): Promise<void> {
  const data = parse(undoSchema, req.body)
  res.json({ restored: await undoPartUses(data.useIds) })
}

export async function deletePartHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const existing = await getPart(id)
  if (!existing) throw notFound('Parte no encontrada')

  const device = deviceOf(req)
  await deletePart(id, device)
  await audit({ action: 'delete', entity: 'part', entityId: id, summary: existing.name, device })
  res.json({ deleted: true })
}
