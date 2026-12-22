import { Request, Response } from 'express'
import prisma from '../lib/prisma'

export async function listTechnicians(req: Request, res: Response) {
  const includeInactive = req.query.all === 'true'
  const technicians = await prisma.technician.findMany({
    where: includeInactive ? undefined : { active: true },
    orderBy: [{ active: 'desc' }, { name: 'asc' }]
  })
  res.json(technicians)
}

export async function createTechnician(req: Request, res: Response) {
  const name = (req.body?.name as string | undefined)?.trim()
  if (!name) {
    res.status(400).json({ error: 'Escribe el nombre del técnico' })
    return
  }

  const existing = await prisma.technician.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } }
  })
  if (existing) {
    if (!existing.active) {
      const reactivated = await prisma.technician.update({
        where: { id: existing.id },
        data: { active: true }
      })
      res.json(reactivated)
      return
    }
    res.status(409).json({ error: `Ya existe un técnico llamado "${existing.name}"` })
    return
  }

  const technician = await prisma.technician.create({ data: { name } })
  res.status(201).json(technician)
}

export async function updateTechnician(req: Request, res: Response) {
  const id = req.params.id as string
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined
  const active = typeof req.body?.active === 'boolean' ? req.body.active : undefined

  if (name !== undefined && !name) {
    res.status(400).json({ error: 'Escribe el nombre del técnico' })
    return
  }

  const technician = await prisma.technician.update({
    where: { id },
    data: { name, active }
  })
  res.json(technician)
}
