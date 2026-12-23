import { Request, Response } from 'express'
import { z } from 'zod'
import { parse } from '../lib/validate'
import { loadStats } from '../services/stats'

const date = z
  .string()
  .datetime({ offset: true, message: 'Fecha inválida' })
  .transform((s) => new Date(s))
  .optional()

const querySchema = z
  .object({ from: date, to: date })
  .refine((q) => !q.from || !q.to || q.from < q.to, {
    message: 'La fecha de inicio debe ser antes de la final'
  })

/** GET /api/stats?from=…&to=… (to no se incluye). Sin fechas: desde siempre. */
export async function statsHandler(req: Request, res: Response): Promise<void> {
  const q = parse(querySchema, req.query)
  res.json(await loadStats({ from: q.from ?? null, to: q.to ?? null }))
}
