import { Request, Response } from 'express'
import prisma from '../lib/prisma'

export async function getNoteSuggestions(_req: Request, res: Response) {
  const items = await prisma.noteSuggestion.findMany({ orderBy: { text: 'asc' } })
  res.json(items)
}

export async function createNoteSuggestion(req: Request, res: Response) {
  const text = (req.body?.text as string | undefined)?.trim()
  if (!text) return res.status(400).json({ error: 'El texto es obligatorio' })

  // avoid duplicates (case-insensitive)
  const existing = await prisma.noteSuggestion.findFirst({
    where: { text: { equals: text, mode: 'insensitive' } }
  })
  if (existing) return res.status(200).json(existing)

  const created = await prisma.noteSuggestion.create({ data: { text } })
  res.status(201).json(created)
}
