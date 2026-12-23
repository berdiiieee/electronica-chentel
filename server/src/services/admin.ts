import { Request, Response, NextFunction } from 'express'
import { HttpError } from '../lib/errors'
import {
  hashSecret,
  normalizeRecoveryCode,
  verifySecret,
  type StoredHash
} from '../lib/secret-hash'
import { getInternal, setInternal } from './settings'
import { deviceKeyOf } from '../middleware/auth'

/**
 * PIN del encargado. Solo protege las tareas de sistema (enlazar PCs, WhatsApp,
 * vaciar la Papelera, respaldos). Al acertar, esa PC queda como "encargado"
 * durante 5 minutos. Todo vive en memoria: al reiniciar se pide de nuevo.
 */
export const PIN_PATTERN = /^\d{4}$/
export const SESSION_MS = 5 * 60_000
const MAX_FAILS = 5
const LOCK_MS = 5 * 60_000

const PIN_KEY = 'adminPin'
const RECOVERY_KEY = 'recoveryCode'

const sessions = new Map<string, number>()
/** Los intentos fallidos cuentan para todas las PCs juntas */
let fails = 0
let lockedUntil = 0

export function resetAdminState(): void {
  sessions.clear()
  fails = 0
  lockedUntil = 0
}

export function adminRemainingMs(deviceKey: string): number {
  const until = sessions.get(deviceKey) ?? 0
  const left = until - Date.now()
  if (left <= 0) sessions.delete(deviceKey)
  return Math.max(0, left)
}

export function lockAdmin(deviceKey: string): void {
  sessions.delete(deviceKey)
}

function grant(deviceKey: string): number {
  sessions.set(deviceKey, Date.now() + SESSION_MS)
  return SESSION_MS
}

export function lockoutRemainingMs(): number {
  return Math.max(0, lockedUntil - Date.now())
}

function assertNotLocked(): void {
  const left = lockoutRemainingMs()
  if (left > 0) {
    const minutes = Math.ceil(left / 60_000)
    throw new HttpError(
      429,
      `Demasiados intentos. Espera ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'} y vuelve a intentar.`,
      { code: 'PIN_LOCKED', retryInMs: left }
    )
  }
  if (lockedUntil && left === 0) {
    lockedUntil = 0
    fails = 0
  }
}

function registerFail(what: string): never {
  fails += 1
  const attemptsLeft = MAX_FAILS - fails
  if (attemptsLeft <= 0) {
    lockedUntil = Date.now() + LOCK_MS
    throw new HttpError(429, 'Demasiados intentos. Espera 5 minutos y vuelve a intentar.', {
      code: 'PIN_LOCKED',
      retryInMs: LOCK_MS
    })
  }
  throw new HttpError(
    403,
    `${what} Te ${attemptsLeft === 1 ? 'queda 1 intento' : `quedan ${attemptsLeft} intentos`}.`,
    { code: 'PIN_WRONG', attemptsLeft }
  )
}

export async function hasPin(): Promise<boolean> {
  return (await getInternal<StoredHash>(PIN_KEY)) !== null
}

export async function setPin(pin: string): Promise<void> {
  if (!PIN_PATTERN.test(pin)) throw new HttpError(400, 'El PIN debe tener 4 números.')
  await setInternal(PIN_KEY, await hashSecret(pin))
}

export async function setRecoveryCode(code: string): Promise<void> {
  const normalized = normalizeRecoveryCode(code)
  if (!normalized) throw new HttpError(400, 'El código de recuperación no es válido.')
  await setInternal(RECOVERY_KEY, await hashSecret(normalized))
}

/** ¿Este es el código de la etiqueta de recuperación guardada? (sin contar intentos) */
export async function isRecoveryCode(code: string): Promise<boolean> {
  const stored = await getInternal<StoredHash>(RECOVERY_KEY)
  const normalized = normalizeRecoveryCode(code)
  if (!stored || !normalized) return false
  return verifySecret(normalized, stored)
}

/** Revisa el PIN y, si es correcto, da permiso de encargado a esa PC. */
export async function unlockWithPin(deviceKey: string, pin: string): Promise<number> {
  assertNotLocked()
  const stored = await getInternal<StoredHash>(PIN_KEY)
  if (!stored)
    throw new HttpError(409, 'Todavía no hay PIN de encargado. Termina la configuración inicial.')
  if (!PIN_PATTERN.test(pin) || !(await verifySecret(pin, stored))) {
    registerFail('PIN incorrecto.')
  }
  fails = 0
  return grant(deviceKey)
}

/** PIN olvidado: con el código de la hoja de recuperación se pone uno nuevo. */
export async function recoverWithCode(
  deviceKey: string,
  code: string,
  newPin: string
): Promise<number> {
  assertNotLocked()
  if (!PIN_PATTERN.test(newPin)) throw new HttpError(400, 'El PIN nuevo debe tener 4 números.')
  const stored = await getInternal<StoredHash>(RECOVERY_KEY)
  const normalized = normalizeRecoveryCode(code)
  if (!stored || !normalized || !(await verifySecret(normalized, stored))) {
    registerFail('El código de recuperación no coincide.')
  }
  fails = 0
  await setPin(newPin)
  return grant(deviceKey)
}

/** Las rutas del encargado piden el PIN; la pantalla lo pide y reintenta. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const key = deviceKeyOf(req)
  if (adminRemainingMs(key) > 0) {
    // Mientras el encargado sigue trabajando, el permiso se alarga: se acaba a los 5
    // minutos de la última acción, no a media edición
    grant(key)
    return next()
  }
  res.status(403).json({
    error: 'Esta acción necesita el PIN del encargado.',
    code: 'ADMIN_REQUIRED'
  })
}
