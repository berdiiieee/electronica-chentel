import { Request, Response } from 'express'
import prisma from '../lib/prisma'
import { notFound } from '../lib/errors'
import { normalizeText } from '../lib/text'
import { parse, requiredText } from '../lib/validate'
import { z } from 'zod'
import { findDeviceType, getSuggestions } from '../services/catalog'
import { listHidden } from '../services/hidden-suggestions'

const catalogInclude = {
  synonyms: { orderBy: { name: 'asc' as const } },
  brands: { orderBy: { name: 'asc' as const } },
  defects: { orderBy: { name: 'asc' as const } }
}

async function requireType(name: string): Promise<{ id: string; name: string }> {
  const type = await findDeviceType(name)
  if (!type) throw notFound('Tipo de aparato no encontrado')
  return type
}

export async function getDeviceTypeSuggestions(req: Request, res: Response): Promise<void> {
  res.json(await getSuggestions(String(req.params.name)))
}

/**
 * Los que se quitaron de la lista también vienen, marcados: al escribir uno se sigue
 * reconociendo ("tele" → "TV / Television"), solo ya no se sugiere.
 */
export async function getDeviceTypes(_req: Request, res: Response): Promise<void> {
  const [types, hidden] = await Promise.all([
    prisma.deviceType.findMany({ include: catalogInclude, orderBy: { name: 'asc' } }),
    listHidden()
  ])
  const removed = new Set(
    hidden.filter((h) => h.list === 'device').map((h) => normalizeText(h.name))
  )
  res.json(types.map((t) => ({ ...t, hidden: removed.has(t.nameKey) })))
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- el tipo lo infiere zod
const nameBody = (message: string) => z.object({ name: requiredText(message, 120) })

export async function createDeviceType(req: Request, res: Response): Promise<void> {
  const { name } = parse(nameBody('Escribe el nombre del aparato'), req.body)
  const existing = await findDeviceType(name)
  if (existing) {
    res.json(
      await prisma.deviceType.findUnique({ where: { id: existing.id }, include: catalogInclude })
    )
    return
  }
  const created = await prisma.deviceType.create({ data: { name, nameKey: normalizeText(name) } })
  res.status(201).json(created)
}

export async function addBrand(req: Request, res: Response): Promise<void> {
  const type = await requireType(String(req.params.name))
  const { name } = parse(nameBody('La marca es obligatoria'), req.body)
  const nameKey = normalizeText(name)
  const brand = await prisma.deviceBrand.upsert({
    where: { deviceTypeId_nameKey: { deviceTypeId: type.id, nameKey } },
    create: { name, nameKey, deviceTypeId: type.id },
    update: {}
  })
  res.status(201).json(brand)
}

export async function addDefect(req: Request, res: Response): Promise<void> {
  const type = await requireType(String(req.params.name))
  const { name } = parse(nameBody('La falla es obligatoria'), req.body)
  const nameKey = normalizeText(name)
  const defect = await prisma.deviceDefect.upsert({
    where: { deviceTypeId_nameKey: { deviceTypeId: type.id, nameKey } },
    create: { name, nameKey, deviceTypeId: type.id },
    update: {}
  })
  res.status(201).json(defect)
}

export async function deleteDeviceType(req: Request, res: Response): Promise<void> {
  const type = await requireType(String(req.params.name))
  await prisma.deviceType.delete({ where: { id: type.id } })
  res.json({ deleted: true })
}

export async function deleteBrand(req: Request, res: Response): Promise<void> {
  const type = await requireType(String(req.params.name))
  await prisma.deviceBrand.deleteMany({
    where: { deviceTypeId: type.id, nameKey: normalizeText(String(req.params.brand)) }
  })
  res.json({ deleted: true })
}

export async function deleteDefect(req: Request, res: Response): Promise<void> {
  const type = await requireType(String(req.params.name))
  await prisma.deviceDefect.deleteMany({
    where: { deviceTypeId: type.id, nameKey: normalizeText(String(req.params.defect)) }
  })
  res.json({ deleted: true })
}
