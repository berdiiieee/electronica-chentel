import { Request, Response } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { conflict, notFound } from '../lib/errors'
import { normalizeText } from '../lib/text'
import { parse, requiredText } from '../lib/validate'

export async function listTechnicians(req: Request, res: Response): Promise<void> {
  const includeInactive = req.query.all === 'true'
  const technicians = await prisma.technician.findMany({
    where: includeInactive ? undefined : { active: true },
    orderBy: [{ active: 'desc' }, { name: 'asc' }]
  })
  res.json(technicians)
}

const nameSchema = requiredText('Escribe el nombre del técnico', 60)

export async function createTechnician(req: Request, res: Response): Promise<void> {
  const { name } = parse(z.object({ name: nameSchema }), req.body)
  const nameKey = normalizeText(name)

  const existing = await prisma.technician.findUnique({ where: { nameKey } })
  if (existing) {
    if (!existing.active) {
      res.json(
        await prisma.technician.update({ where: { id: existing.id }, data: { active: true } })
      )
      return
    }
    throw conflict(`Ya existe un técnico llamado "${existing.name}"`)
  }

  res.status(201).json(await prisma.technician.create({ data: { name, nameKey } }))
}

export async function updateTechnician(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const data = parse(
    z.object({ name: nameSchema.optional(), active: z.boolean().optional() }),
    req.body
  )

  const current = await prisma.technician.findUnique({ where: { id } })
  if (!current) throw notFound('Técnico no encontrado')

  let nameKey: string | undefined
  if (data.name) {
    nameKey = normalizeText(data.name)
    const other = await prisma.technician.findUnique({ where: { nameKey } })
    if (other && other.id !== id) throw conflict(`Ya existe un técnico llamado "${other.name}"`)
  }

  res.json(await prisma.technician.update({ where: { id }, data: { ...data, nameKey } }))
}
