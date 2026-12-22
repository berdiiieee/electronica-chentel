import { Request, Response } from 'express'
import { z } from 'zod'
import { parse } from '../lib/validate'
import {
  PIN_PATTERN,
  adminRemainingMs,
  hasPin,
  lockAdmin,
  lockoutRemainingMs,
  recoverWithCode,
  setPin,
  unlockWithPin
} from '../services/admin'
import { audit } from '../services/audit'
import { deviceKeyOf, deviceOf } from '../middleware/auth'

const pinField = (message: string): z.ZodString =>
  z.string({ required_error: message, invalid_type_error: message }).regex(PIN_PATTERN, message)

/** Si esta PC tiene permiso de encargado y por cuánto tiempo (en ms, sin depender del reloj de cada PC). */
export async function adminStatusHandler(req: Request, res: Response): Promise<void> {
  res.json({
    hasPin: await hasPin(),
    remainingMs: adminRemainingMs(deviceKeyOf(req)),
    lockedForMs: lockoutRemainingMs()
  })
}

export async function unlockHandler(req: Request, res: Response): Promise<void> {
  const { pin } = parse(z.object({ pin: z.string({ required_error: 'Escribe el PIN' }) }), req.body)
  const remainingMs = await unlockWithPin(deviceKeyOf(req), pin)
  res.json({ remainingMs })
}

export function lockHandler(req: Request, res: Response): void {
  lockAdmin(deviceKeyOf(req))
  res.json({ remainingMs: 0 })
}

/** Ya pasó requireAdmin: solo confirma (lo usa la pantalla antes de acciones locales). */
export function checkHandler(req: Request, res: Response): void {
  res.json({ remainingMs: adminRemainingMs(deviceKeyOf(req)) })
}

export async function changePinHandler(req: Request, res: Response): Promise<void> {
  const { pin } = parse(z.object({ pin: pinField('El PIN nuevo debe tener 4 números') }), req.body)
  await setPin(pin)
  await audit({
    action: 'pin-change',
    entity: 'system',
    summary: 'Se cambió el PIN del encargado',
    device: deviceOf(req)
  })
  res.json({ changed: true })
}

export async function recoverHandler(req: Request, res: Response): Promise<void> {
  const data = parse(
    z.object({
      recoveryCode: z.string({ required_error: 'Escribe el código de recuperación' }),
      pin: pinField('El PIN nuevo debe tener 4 números')
    }),
    req.body
  )
  const remainingMs = await recoverWithCode(deviceKeyOf(req), data.recoveryCode, data.pin)
  await audit({
    action: 'pin-recover',
    entity: 'system',
    summary: 'Se puso un PIN nuevo con el código de recuperación',
    device: deviceOf(req)
  })
  res.json({ remainingMs })
}
