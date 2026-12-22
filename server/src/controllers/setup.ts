import { Request, Response } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { conflict } from '../lib/errors'
import { parse, requiredText } from '../lib/validate'
import { getInternal, setInternal, updateSettings } from '../services/settings'
import { PIN_PATTERN, setPin, setRecoveryCode } from '../services/admin'
import { TICKET_COUNTER, formatTicket } from '../services/ticket'
import { audit } from '../services/audit'
import { deviceOf } from '../middleware/auth'
import { normalizeRecoveryCode } from '../lib/secret-hash'
import { runBackup, setupBackups } from '../services/backup'

export async function isSetupDone(): Promise<boolean> {
  return (await getInternal('setupDone')) !== null
}

export async function setupStatusHandler(_req: Request, res: Response): Promise<void> {
  const [setupDone, notes] = await Promise.all([isSetupDone(), prisma.serviceNote.count()])
  res.json({ setupDone, hasNotes: notes > 0 })
}

const initSchema = z.object({
  businessName: requiredText('Escribe el nombre del taller', 80),
  pin: z
    .string({ required_error: 'Escribe el PIN del encargado' })
    .regex(PIN_PATTERN, 'El PIN debe tener 4 números'),
  firstFolio: z.coerce
    .number({ invalid_type_error: 'El folio inicial debe ser un número' })
    .int('El folio inicial debe ser un número entero')
    .min(1, 'El folio inicial debe ser 1 o mayor')
    .max(999_999, 'El folio inicial es demasiado grande'),
  recoveryCode: z
    .string({ required_error: 'Falta el código de recuperación' })
    .refine((v) => normalizeRecoveryCode(v) !== null, 'El código de recuperación no es válido'),
  /** Respaldos (opcional): contraseña y carpeta */
  backup: z.object({ password: z.string(), folder: z.string().optional() }).optional()
})

/**
 * Configuración inicial de la PC principal. Funciona una sola vez y solo desde
 * la propia PC principal (la ruta no existe en el canal de red).
 */
export async function setupInitHandler(req: Request, res: Response): Promise<void> {
  if (await isSetupDone()) throw conflict('La configuración inicial ya se hizo.')
  const data = parse(initSchema, req.body)

  // Lo que puede fallar por datos del usuario va primero, antes de guardar nada
  if (data.backup) {
    await setupBackups({ ...data.backup, recoveryCode: data.recoveryCode })
  }
  await setPin(data.pin)
  await setRecoveryCode(data.recoveryCode)
  await updateSettings({ businessName: data.businessName })

  // El folio solo se mueve si todavía no hay notas (nunca debe retroceder)
  let folioNote = ''
  if ((await prisma.serviceNote.count()) === 0) {
    await prisma.counter.upsert({
      where: { name: TICKET_COUNTER },
      create: { name: TICKET_COUNTER, value: data.firstFolio - 1 },
      update: { value: data.firstFolio - 1 }
    })
    folioNote = `, primer folio ${formatTicket(data.firstFolio)}`
  }

  await setInternal('setupDone', { at: new Date().toISOString() })
  await audit({
    action: 'setup',
    entity: 'system',
    summary: `Configuración inicial: ${data.businessName}${folioNote}`,
    device: deviceOf(req)
  })
  if (data.backup) void runBackup('setup')
  res.status(201).json({ setupDone: true })
}
