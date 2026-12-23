import { Request, Response } from 'express'
import { parse } from '../lib/validate'
import { labelSchema } from '../lib/label-data'
import { forgetLabel, listLabels, saveLabel } from '../services/labels'

export async function listLabelsHandler(_req: Request, res: Response): Promise<void> {
  res.json(await listLabels())
}

export async function saveLabelHandler(req: Request, res: Response): Promise<void> {
  res.status(201).json(await saveLabel(parse(labelSchema, req.body)))
}

export async function forgetLabelHandler(req: Request, res: Response): Promise<void> {
  res.json(await forgetLabel(req.params.id as string))
}
