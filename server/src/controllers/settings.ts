import { Request, Response } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { parse, RANGE_ERROR, rangeFields, validRange } from '../lib/validate'
import { getSettings, settingsSchema, updateSettings, type AppSettings } from '../services/settings'
import { audit } from '../services/audit'
import { deviceOf } from '../middleware/auth'

export async function getSettingsHandler(_req: Request, res: Response): Promise<void> {
  res.json(await getSettings())
}

/** Cómo se llama cada opción en el historial */
const LABELS: Record<keyof AppSettings, string> = {
  businessName: 'nombre del taller',
  businessHours: 'horario',
  warrantyDays: 'días de garantía',
  templateReceived: 'mensaje de recibido',
  templateReady: 'mensaje de listo',
  templateUnrepaired: 'mensaje de sin arreglo',
  templateDeclined: 'mensaje de sin reparar',
  templateDelivered: 'mensaje de entregado',
  templateReminder: 'mensaje de recordatorio',
  reminderDays: 'días para recordar'
}

export async function updateSettingsHandler(req: Request, res: Response): Promise<void> {
  const patch = parse(settingsSchema.partial(), req.body)
  const before = await getSettings()
  const settings = await updateSettings(patch)
  // En el historial, solo lo que de verdad cambió
  const changed = (Object.keys(patch) as Array<keyof AppSettings>).filter(
    (k) => JSON.stringify(before[k]) !== JSON.stringify(settings[k])
  )
  if (changed.length > 0) {
    await audit({
      action: 'settings',
      entity: 'settings',
      summary: `Cambió: ${changed.map((k) => LABELS[k] ?? k).join(', ')}`,
      device: deviceOf(req)
    })
  }
  res.json(settings)
}

const auditQuery = z
  .object({ ...rangeFields, limit: z.coerce.number().int().min(1).max(500).catch(100) })
  .refine(validRange, RANGE_ERROR)

/** Últimas acciones importantes (historial); con fechas, las de ese periodo. */
export async function listAuditHandler(req: Request, res: Response): Promise<void> {
  const { from, to, limit } = parse(auditQuery, req.query)
  res.json(
    await prisma.auditLog.findMany({
      where: { createdAt: { gte: from, lt: to } },
      orderBy: { createdAt: 'desc' },
      take: limit
    })
  )
}
