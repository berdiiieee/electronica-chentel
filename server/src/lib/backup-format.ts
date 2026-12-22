import crypto from 'crypto'
import fs from 'fs'
import zlib from 'zlib'
import { promisify } from 'util'

/**
 * Formato de respaldo .chbk (lo usan el servidor al respaldar y main al restaurar).
 *
 *   "CHBK" + versión (1 byte) + largo del encabezado (uint32 BE) + encabezado JSON
 *   + IV (12) + etiqueta GCM (16) + datos
 *
 * Los datos son la base (copia con VACUUM INTO) comprimida con gzip y cifrada
 * con AES-256-GCM usando una llave de datos (DEK) aleatoria. El encabezado va
 * como "datos adicionales" de GCM: si alguien lo cambia, el archivo no abre.
 * El encabezado lleva la DEK cifrada dos veces: con la contraseña de respaldos
 * y con el código de la etiqueta de recuperación (cada una con scrypt).
 *
 * IMPORTANTE: usa node:sqlite solo sobre COPIAS, nunca sobre la base viva
 * (ver la trampa 1 en docs/plan-siguiente-fase.md).
 */
const MAGIC = Buffer.from('CHBK')
const VERSION = 1
const scrypt = promisify(crypto.scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions
) => Promise<Buffer>
const gzip = promisify(zlib.gzip)
const gunzip = promisify(zlib.gunzip)

export interface KeyWrap {
  kind: 'password' | 'recovery'
  N: number
  r: number
  p: number
  salt: string
  iv: string
  tag: string
  key: string
}

export interface BackupSummary {
  notes: number
  clients: number
  lastFolio: string | null
}

export interface BackupHeader extends BackupSummary {
  v: 1
  app: 'chentel'
  createdAt: string
  device: string
  businessName: string
  wraps: KeyWrap[]
}

export class BackupFormatError extends Error {}

const N = 2 ** 15
const R = 8
const P = 1

function kek(secret: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return scrypt(secret, salt, 32, { N: n, r, p, maxmem: 256 * n * r })
}

export function newDataKey(): Buffer {
  return crypto.randomBytes(32)
}

/** Cifra la DEK con un secreto (contraseña o código de recuperación ya normalizado). */
export async function wrapKey(
  dek: Buffer,
  secret: string,
  kind: KeyWrap['kind']
): Promise<KeyWrap> {
  const salt = crypto.randomBytes(16)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', await kek(secret, salt, N, R, P), iv)
  const key = Buffer.concat([cipher.update(dek), cipher.final()])
  return {
    kind,
    N,
    r: R,
    p: P,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    key: key.toString('base64')
  }
}

/** Devuelve la DEK si el secreto abre esa envoltura, o null. */
export async function unwrapKey(wrap: KeyWrap, secret: string): Promise<Buffer | null> {
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      await kek(secret, Buffer.from(wrap.salt, 'base64'), wrap.N, wrap.r, wrap.p),
      Buffer.from(wrap.iv, 'base64')
    )
    decipher.setAuthTag(Buffer.from(wrap.tag, 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(wrap.key, 'base64')), decipher.final()])
  } catch {
    return null
  }
}

export async function encryptBackup(
  db: Buffer,
  dek: Buffer,
  header: BackupHeader
): Promise<Buffer> {
  const headerBytes = Buffer.from(JSON.stringify(header), 'utf8')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv)
  cipher.setAAD(headerBytes)
  const data = Buffer.concat([cipher.update(await gzip(db)), cipher.final()])
  const len = Buffer.alloc(4)
  len.writeUInt32BE(headerBytes.length)
  return Buffer.concat([
    MAGIC,
    Buffer.from([VERSION]),
    len,
    headerBytes,
    iv,
    cipher.getAuthTag(),
    data
  ])
}

function split(file: Buffer): { header: BackupHeader; headerBytes: Buffer; rest: Buffer } {
  if (file.length < 9 || !file.subarray(0, 4).equals(MAGIC)) {
    throw new BackupFormatError('Este archivo no es un respaldo de Electrónica Chentel.')
  }
  if (file[4] !== VERSION) {
    throw new BackupFormatError(
      'Este respaldo es de una versión más nueva del programa. Actualiza el programa.'
    )
  }
  const len = file.readUInt32BE(5)
  if (9 + len + 28 > file.length)
    throw new BackupFormatError('El respaldo está incompleto o dañado.')
  const headerBytes = file.subarray(9, 9 + len)
  let header: BackupHeader
  try {
    header = JSON.parse(headerBytes.toString('utf8')) as BackupHeader
  } catch {
    throw new BackupFormatError('El respaldo está dañado.')
  }
  if (header.app !== 'chentel' || !Array.isArray(header.wraps)) {
    throw new BackupFormatError('Este archivo no es un respaldo de Electrónica Chentel.')
  }
  return { header, headerBytes, rest: file.subarray(9 + len) }
}

export function readBackupHeader(file: Buffer): BackupHeader {
  return split(file).header
}

/** Lee solo el encabezado sin cargar todo el archivo. */
export function readBackupHeaderFromPath(filePath: string): BackupHeader {
  const fd = fs.openSync(filePath, 'r')
  try {
    const start = Buffer.alloc(9)
    fs.readSync(fd, start, 0, 9, 0)
    if (!start.subarray(0, 4).equals(MAGIC)) {
      throw new BackupFormatError('Este archivo no es un respaldo de Electrónica Chentel.')
    }
    const len = start.readUInt32BE(5)
    if (len > 1_000_000) throw new BackupFormatError('El respaldo está dañado.')
    const head = Buffer.alloc(9 + len + 28)
    fs.readSync(fd, head, 0, head.length, 0)
    return split(head).header
  } finally {
    fs.closeSync(fd)
  }
}

/** Prueba el secreto con cada envoltura (contraseña o etiqueta). */
export async function unlockBackupKey(
  header: BackupHeader,
  secrets: string[]
): Promise<Buffer | null> {
  for (const wrap of header.wraps) {
    for (const secret of secrets) {
      if (!secret) continue
      const dek = await unwrapKey(wrap, secret)
      if (dek) return dek
    }
  }
  return null
}

export async function decryptBackup(file: Buffer, dek: Buffer): Promise<Buffer> {
  const { headerBytes, rest } = split(file)
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', dek, rest.subarray(0, 12))
    decipher.setAAD(headerBytes)
    decipher.setAuthTag(rest.subarray(12, 28))
    const gz = Buffer.concat([decipher.update(rest.subarray(28)), decipher.final()])
    return await gunzip(gz)
  } catch {
    throw new BackupFormatError('El respaldo está dañado o fue modificado.')
  }
}

/**
 * Revisa una COPIA de la base: integridad y cuántas notas y clientes tiene.
 * Nunca llamar con la base viva.
 */
export async function verifyDatabaseCopy(
  dbPath: string
): Promise<{ ok: true; summary: BackupSummary } | { ok: false; error: string }> {
  const { DatabaseSync } = await import('node:sqlite')
  let db: InstanceType<typeof DatabaseSync> | null = null
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const rows = db.prepare('PRAGMA integrity_check').all() as Array<Record<string, unknown>>
    const result = rows.map((r) => Object.values(r)[0]).join('; ')
    if (result !== 'ok')
      return { ok: false, error: `La copia no pasó la revisión: ${result.slice(0, 200)}` }
    const notes = Number(
      (db.prepare('SELECT COUNT(*) AS n FROM service_notes').get() as { n: number }).n
    )
    const clients = Number(
      (db.prepare('SELECT COUNT(*) AS n FROM clients').get() as { n: number }).n
    )
    const counter = db.prepare(`SELECT value FROM counters WHERE name = 'ticket'`).get() as
      | { value: number }
      | undefined
    const lastFolio =
      counter && Number(counter.value) > 0 ? `ID-${String(counter.value).padStart(4, '0')}` : null
    return { ok: true, summary: { notes, clients, lastFolio } }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  } finally {
    db?.close()
  }
}

/** Escritura atómica con fsync: o queda el archivo completo o no queda nada. */
export function writeFileDurable(filePath: string, data: Buffer): void {
  const tmp = `${filePath}.tmp`
  const fd = fs.openSync(tmp, 'w')
  try {
    fs.writeSync(fd, data)
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  fs.renameSync(tmp, filePath)
}
