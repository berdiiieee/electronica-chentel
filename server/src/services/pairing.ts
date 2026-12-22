import crypto from 'crypto'
import { HttpError } from '../lib/errors'
import { safeEqual } from '../lib/secret-hash'

/**
 * Código de enlace de 6 dígitos: dura 10 minutos, sirve una sola vez y se
 * invalida después de 5 intentos fallidos. Vive solo en memoria.
 *
 * La otra PC no manda el código: manda HMAC(código, huella del certificado que
 * ve). Si alguien se mete en medio con otro certificado, la huella no coincide
 * y el enlace se rechaza.
 */
export const PAIRING_MS = 10 * 60_000
const MAX_ATTEMPTS = 5

let active: { code: string; expiresAt: number; attempts: number } | null = null

export function createPairingCode(): { code: string; expiresInMs: number } {
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')
  active = { code, expiresAt: Date.now() + PAIRING_MS, attempts: 0 }
  return { code, expiresInMs: PAIRING_MS }
}

export function cancelPairing(): void {
  active = null
}

export function pairingProof(code: string, fingerprint: string): string {
  return crypto.createHmac('sha256', code).update(fingerprint.toUpperCase()).digest('hex')
}

/** Revisa la prueba de la otra PC. Si es correcta, el código ya no sirve más. */
export function consumePairingProof(proof: string, ownFingerprint: string): void {
  if (!active || Date.now() > active.expiresAt) {
    active = null
    throw new HttpError(
      400,
      'El código de enlace ya venció o no existe. Pide uno nuevo en la PC principal.',
      { code: 'PAIRING_EXPIRED' }
    )
  }
  const expected = pairingProof(active.code, ownFingerprint)
  if (!safeEqual(String(proof).toLowerCase(), expected)) {
    active.attempts += 1
    if (active.attempts >= MAX_ATTEMPTS) {
      active = null
      throw new HttpError(
        400,
        'Demasiados intentos con el código equivocado. Pide uno nuevo en la PC principal.',
        { code: 'PAIRING_EXPIRED' }
      )
    }
    throw new HttpError(
      400,
      'El código no es correcto. Revísalo en la pantalla de la PC principal.',
      {
        code: 'PAIRING_WRONG'
      }
    )
  }
  active = null
}
