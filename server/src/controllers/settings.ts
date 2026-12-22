import { Request, Response } from 'express'
import prisma from '../lib/prisma'
import { parse } from '../lib/validate'
import { getSettings, settingsSchema, updateSettings } from '../services/settings'
import { audit } from '../services/audit'
import { deviceOf } from '../middleware/auth'

export async function getSettingsHandler(_req: Request, res: Response): Promise<void> {
  res.json(await getSettings())
}

export async function updateSettingsHandler(req: Request, res: Response): Promise<void> {
  const patch = parse(settingsSchema.partial(), req.body)
  const settings = await updateSettings(patch)
  await audit({
    action: 'settings',
    entity: 'settings',
    summary: `Cambió: ${Object.keys(patch).join(', ')}`,
    device: deviceOf(req)
  })
  res.json(settings)
}

/** Últimas acciones importantes (historial). */
export async function listAuditHandler(req: Request, res: Response): Promise<void> {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500)
  res.json(await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: limit }))
}
