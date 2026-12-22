import { Request, Response } from 'express'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { listParts, getPart, createPart, updatePart, deletePart } from '../services/parts.service'

export async function listPartsHandler(req: Request, res: Response): Promise<void> {
  const origin = req.query.origin as string | undefined
  const parts = await listParts({ origin })
  res.json(parts)
}

export async function getPartHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string

  const part = await getPart(id)
  if (!part) {
    res.status(404).json({ error: 'Parte no encontrada' })
    return
  }

  res.json(part)
}

export async function createPartHandler(req: Request, res: Response): Promise<void> {
  const { name, quantity, origin, sourceProductId, purchasePrice, status } = req.body

  if (!name || !String(name).trim()) {
    res.status(400).json({ error: 'El nombre es obligatorio' })
    return
  }

  const validOrigins = ['purchased', 'from_product']
  if (!origin || !validOrigins.includes(origin)) {
    res.status(400).json({ error: 'El origen debe ser purchased o from_product' })
    return
  }

  const quantityNum = Number(quantity ?? 1)
  if (isNaN(quantityNum) || quantityNum <= 0) {
    res.status(400).json({ error: 'La cantidad debe ser un número válido' })
    return
  }

  if (origin === 'from_product' && !sourceProductId) {
    res.status(400).json({ error: 'Una parte de origen from_product debe indicar sourceProductId' })
    return
  }

  if (status && !['available', 'out_of_stock'].includes(status)) {
    res.status(400).json({ error: 'Estado inválido' })
    return
  }

  const part = await createPart({
    name: String(name).trim(),
    quantity: Math.floor(quantityNum),
    origin,
    sourceProductId: sourceProductId || undefined,
    purchasePrice:
      purchasePrice === undefined || purchasePrice === null || purchasePrice === ''
        ? undefined
        : Number(purchasePrice),
    status: status || 'available'
  })

  res.status(201).json(part)
}

export async function updatePartHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string
  const { name, quantity, origin, sourceProductId, purchasePrice, status } = req.body

  const existing = await getPart(id)
  if (!existing) {
    res.status(404).json({ error: 'Parte no encontrada' })
    return
  }

  if (name !== undefined && !String(name).trim()) {
    res.status(400).json({ error: 'El nombre es obligatorio' })
    return
  }

  if (origin !== undefined && !['purchased', 'from_product'].includes(origin)) {
    res.status(400).json({ error: 'El origen debe ser purchased o from_product' })
    return
  }

  if (quantity !== undefined) {
    const quantityNum = Number(quantity)
    if (isNaN(quantityNum) || quantityNum < 0) {
      res.status(400).json({ error: 'La cantidad debe ser un número válido' })
      return
    }
  }

  if (status !== undefined && !['available', 'out_of_stock'].includes(status)) {
    res.status(400).json({ error: 'Estado inválido' })
    return
  }

  const part = await updatePart(id, {
    name: name === undefined ? undefined : String(name).trim(),
    quantity: quantity === undefined ? undefined : Math.floor(Number(quantity)),
    origin: origin || undefined,
    sourceProductId:
      sourceProductId === undefined ? existing.sourceProductId : sourceProductId || null,
    purchasePrice:
      purchasePrice === undefined
        ? existing.purchasePrice
        : purchasePrice === ''
          ? null
          : Number(purchasePrice),
    status: status || undefined
  })

  res.json(part)
}

export async function deletePartHandler(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string

  const existing = await getPart(id)
  if (!existing) {
    res.status(404).json({ error: 'Parte no encontrada' })
    return
  }

  const device = deviceOf(req)
  await deletePart(id, device)
  await audit({ action: 'delete', entity: 'part', entityId: id, summary: existing.name, device })
  res.json({ deleted: true })
}
