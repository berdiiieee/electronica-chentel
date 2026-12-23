import { Request, Response } from 'express'
import { z } from 'zod'
import { parse } from '../lib/validate'
import { loadConfig } from '../config'
import { deviceOf } from '../middleware/auth'
import { previewLegacy, runLegacyImport } from '../services/legacy-import'

/**
 * Traer datos del programa anterior. Solo en el canal local de la PC principal: la
 * ruta del archivo es de esta PC (la eligió su ventana) y la otra PC no la ve.
 */
const fileSchema = z.object({
  file: z.string({ required_error: 'Elige el archivo' }).min(1, 'Elige el archivo').max(1000)
})

export async function legacyPreviewHandler(req: Request, res: Response): Promise<void> {
  const { file } = parse(fileSchema, req.body)
  res.json(await previewLegacy(file))
}

export async function legacyImportHandler(req: Request, res: Response): Promise<void> {
  const { file } = parse(fileSchema, req.body)
  res.json(await runLegacyImport(file, { dataDir: loadConfig().dataDir, device: deviceOf(req) }))
}
