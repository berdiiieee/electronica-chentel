import { Request, Response } from 'express'
import { z } from 'zod'
import { parse } from '../lib/validate'
import { labelSchema } from '../lib/label-data'
import { forgetLabel, listLabels, noteLabels, saveLabel } from '../services/labels'

export async function listLabelsHandler(_req: Request, res: Response): Promise<void> {
  res.json(await listLabels())
}

const noteQuery = z.object({ code: z.string().max(40) })

export async function noteLabelsHandler(req: Request, res: Response): Promise<void> {
  res.json(await noteLabels(parse(noteQuery, req.query).code))
}

export async function saveLabelHandler(req: Request, res: Response): Promise<void> {
  res.status(201).json(await saveLabel(parse(labelSchema, req.body)))
}

export async function forgetLabelHandler(req: Request, res: Response): Promise<void> {
  res.json(await forgetLabel(req.params.id as string))
}
