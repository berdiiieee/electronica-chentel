import { Request, Response } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { normalizeText } from '../lib/text'
import { parse, requiredText } from '../lib/validate'

export async function getNoteSuggestions(_req: Request, res: Response): Promise<void> {
  res.json(await prisma.noteSuggestion.findMany({ orderBy: { text: 'asc' } }))
}

export async function createNoteSuggestion(req: Request, res: Response): Promise<void> {
  const { text } = parse(z.object({ text: requiredText('El texto es obligatorio', 200) }), req.body)
  const textKey = normalizeText(text)
  const suggestion = await prisma.noteSuggestion.upsert({
    where: { textKey },
    create: { text, textKey },
    update: {}
  })
  res.status(201).json(suggestion)
}
