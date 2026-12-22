import crypto from 'crypto'
import { promisify } from 'util'

const scrypt = promisify(crypto.scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions
) => Promise<Buffer>

/** Hash guardado en la base: lleva sus parámetros para poder subirlos después. */
export interface StoredHash {
  algo: 'scrypt'
  N: number
  r: number
  p: number
  salt: string
  hash: string
}

const N = 2 ** 15
const R = 8
const P = 1
const KEYLEN = 32

function derive(secret: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  // scrypt usa 128·N·r bytes de memoria; el límite por defecto (32 MB) no alcanza
  return scrypt(secret, salt, KEYLEN, { N, r, p, maxmem: 256 * N * r })
}

export async function hashSecret(secret: string): Promise<StoredHash> {
  const salt = crypto.randomBytes(16)
  const hash = await derive(secret, salt, N, R, P)
  return {
    algo: 'scrypt',
    N,
    r: R,
    p: P,
    salt: salt.toString('base64'),
    hash: hash.toString('base64')
  }
}

export async function verifySecret(secret: string, stored: StoredHash | null): Promise<boolean> {
  if (!stored || stored.algo !== 'scrypt') return false
  const expected = Buffer.from(stored.hash, 'base64')
  const actual = await derive(
    secret,
    Buffer.from(stored.salt, 'base64'),
    stored.N,
    stored.r,
    stored.p
  )
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
}

export function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex')
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb)
}

/**
 * Código de recuperación: 20 caracteres base32 de Crockford (sin I, L, O, U),
 * en 4 grupos de 5. Al leerlo se perdonan guiones, espacios, minúsculas y las
 * letras que se confunden con números (O→0, I/L→1).
 */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function normalizeRecoveryCode(input: string): string | null {
  const clean = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (clean.length !== 20) return null
  for (const ch of clean) if (!CROCKFORD.includes(ch)) return null
  return clean
}

export function formatRecoveryCode(normalized: string): string {
  return normalized.match(/.{1,5}/g)?.join('-') ?? normalized
}

export function generateRecoveryCode(): string {
  const bytes = crypto.randomBytes(20)
  let out = ''
  for (const b of bytes) out += CROCKFORD[b & 31]
  return formatRecoveryCode(out)
}
