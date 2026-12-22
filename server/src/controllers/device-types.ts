import { Request, Response } from 'express'
import prisma from '../lib/prisma'
import { getSuggestions } from '../services/catalog'

export async function getDeviceTypeSuggestions(req: Request, res: Response) {
  const name = req.params.name as string
  res.json(await getSuggestions(name))
}

export async function getDeviceTypes(_req: Request, res: Response) {
  const types = await prisma.deviceType.findMany({
    include: {
      synonyms: { orderBy: { name: 'asc' } },
      brands: { orderBy: { name: 'asc' } },
      defects: { orderBy: { name: 'asc' } }
    },
    orderBy: { name: 'asc' }
  })
  res.json(types)
}

export async function getDeviceTypeByName(req: Request, res: Response) {
  const name = req.params.name as string
  const type = await prisma.deviceType.findFirst({
    where: {
      OR: [
        { name: { equals: name, mode: 'insensitive' } },
        { synonyms: { some: { name: { equals: name, mode: 'insensitive' } } } }
      ]
    },
    include: {
      synonyms: { orderBy: { name: 'asc' } },
      brands: { orderBy: { name: 'asc' } },
      defects: { orderBy: { name: 'asc' } }
    }
  })

  if (!type) {
    res.status(404).json({ error: 'Tipo de dispositivo no encontrado' })
    return
  }

  res.json(type)
}

export async function createDeviceType(req: Request, res: Response) {
  const name = (req.body?.name as string | undefined)?.trim()
  if (!name) return res.status(400).json({ error: 'Nombre requerido' })

  // check existing (case-insensitive)
  const existing = await prisma.deviceType.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    include: { brands: true, defects: true, synonyms: true }
  })
  if (existing) return res.status(200).json(existing)

  const created = await prisma.deviceType.create({ data: { name } })
  res.status(201).json(created)
}

export async function addBrand(req: Request, res: Response) {
  const typeName = req.params.name as string
  const brandName = (req.body?.name as string | undefined)?.trim()
  if (!brandName) return res.status(400).json({ error: 'La marca es obligatoria' })

  const type = await prisma.deviceType.findFirst({
    where: { name: { equals: typeName, mode: 'insensitive' } }
  })
  if (!type) return res.status(404).json({ error: 'Tipo de dispositivo no encontrado' })

  const exists = await prisma.deviceBrand.findFirst({
    where: { deviceTypeId: type.id, name: { equals: brandName, mode: 'insensitive' } }
  })
  if (exists) return res.status(200).json(exists)

  const created = await prisma.deviceBrand.create({
    data: { name: brandName, deviceTypeId: type.id }
  })
  res.status(201).json(created)
}

export async function addDefect(req: Request, res: Response) {
  const typeName = req.params.name as string
  const defectName = (req.body?.name as string | undefined)?.trim()
  if (!defectName) return res.status(400).json({ error: 'El defecto es obligatorio' })

  const type = await prisma.deviceType.findFirst({
    where: { name: { equals: typeName, mode: 'insensitive' } }
  })
  if (!type) return res.status(404).json({ error: 'Tipo de dispositivo no encontrado' })

  const exists = await prisma.deviceDefect.findFirst({
    where: { deviceTypeId: type.id, name: { equals: defectName, mode: 'insensitive' } }
  })
  if (exists) return res.status(200).json(exists)

  const created = await prisma.deviceDefect.create({
    data: { name: defectName, deviceTypeId: type.id }
  })
  res.status(201).json(created)
}

export async function deleteDeviceType(req: Request, res: Response) {
  const name = req.params.name as string

  const type = await prisma.deviceType.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } }
  })
  if (!type) return res.status(404).json({ error: 'Tipo de dispositivo no encontrado' })

  await prisma.deviceType.delete({ where: { id: type.id } })
  res.json({ deleted: true })
}

export async function deleteBrand(req: Request, res: Response) {
  const typeName = req.params.name as string
  const brandName = req.params.brand as string

  const type = await prisma.deviceType.findFirst({
    where: { name: { equals: typeName, mode: 'insensitive' } }
  })
  if (!type) return res.status(404).json({ error: 'Tipo de dispositivo no encontrado' })

  await prisma.deviceBrand.deleteMany({
    where: { deviceTypeId: type.id, name: { equals: brandName, mode: 'insensitive' } }
  })
  res.json({ deleted: true })
}

export async function deleteDefect(req: Request, res: Response) {
  const typeName = req.params.name as string
  const defectName = req.params.defect as string

  const type = await prisma.deviceType.findFirst({
    where: { name: { equals: typeName, mode: 'insensitive' } }
  })
  if (!type) return res.status(404).json({ error: 'Tipo de dispositivo no encontrado' })

  await prisma.deviceDefect.deleteMany({
    where: { deviceTypeId: type.id, name: { equals: defectName, mode: 'insensitive' } }
  })
  res.json({ deleted: true })
}
