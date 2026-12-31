import { Request, Response } from 'express'
import { z } from 'zod'
import { parse, RANGE_ERROR, rangeFields, validRange } from '../lib/validate'
import { loadStats } from '../services/stats'

const querySchema = z.object(rangeFields).refine(validRange, RANGE_ERROR)

/** GET /api/stats?from=…&to=… (to no se incluye). Sin fechas: desde siempre. */
export async function statsHandler(req: Request, res: Response): Promise<void> {
  const q = parse(querySchema, req.query)
  res.json(await loadStats({ from: q.from ?? null, to: q.to ?? null }))
}
