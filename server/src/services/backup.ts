import fs from 'fs'
import path from 'path'
import prisma from '../lib/prisma'
import { changes } from '../lib/changes'
import { HttpError } from '../lib/errors'
import { normalizeRecoveryCode } from '../lib/secret-hash'
import {
  decryptBackup,
  encryptBackup,
  newDataKey,
  unwrapKey,
  verifyDatabaseCopy,
  wrapKey,
  writeFileDurable,
  type BackupHeader,
  type KeyWrap
} from '../lib/backup-format'
import { getInternal, getSettings, setInternal } from './settings'
import { getPrincipalName } from './device-name'
import { selectToKeep } from '../lib/backup-retention'
import { dateFromName } from '../lib/backup-names'

/**
 * Respaldos cifrados de la PC principal.
 * - La llave de datos (DEK) la guarda main con la protección del sistema y la
 *   manda al arrancar; aquí solo vive en memoria.
 * - Cuándo: al abrir si el último tiene más de 20 h, cada 24 h con la app
 *   abierta, al cerrar si hubo cambios, y con "Respaldar ahora".
 * - Se quedan todos los de las últimas 48 h, 14 diarios, 8 semanales y 12 mensuales.
 */
export const PASSWORD_MIN = 8
const OPEN_AFTER_MS = 20 * 60 * 60_000
const EVERY_MS = 24 * 60 * 60_000
export const STALE_MS = 26 * 60 * 60_000
const CHECK_EVERY_MS = 60 * 60_000
const EXT = '.chbk'

interface BackupConfig {
  folder: string
}

let dataKey: Buffer | null = null
let dataDir = ''
let defaultFolder = ''
let running: Promise<unknown> | null = null
let dirty = false
let checkTimer: NodeJS.Timeout | null = null
let onNewKey: (key: Buffer) => void = () => undefined

/** Las tablas que no cuentan como "cambios" para el respaldo al cerrar */
const IGNORED = new Set(['BackupLog', 'Device'])
changes.on('changes', (entities: string[]) => {
  if (entities.some((e) => !IGNORED.has(e))) dirty = true
})

export function configureBackups(opts: {
  dataDir: string
  defaultFolder: string
  onNewKey: (key: Buffer) => void
}): void {
  dataDir = opts.dataDir
  defaultFolder = opts.defaultFolder
  onNewKey = opts.onNewKey
}

export function setDataKey(key: Buffer | null): void {
  dataKey = key
}

export function getDefaultFolder(): string {
  return defaultFolder
}

async function getConfig(): Promise<BackupConfig | null> {
  return getInternal<BackupConfig>('backup')
}

async function getWraps(): Promise<KeyWrap[]> {
  return (await getInternal<KeyWrap[]>('backupKeys')) ?? []
}

export async function isConfigured(): Promise<boolean> {
  return (await getConfig()) !== null && (await getWraps()).length > 0
}

/** Revisa que la carpeta exista y se pueda escribir (la crea si falta). */
export function checkFolder(folder: string): string | null {
  if (!folder || !path.isAbsolute(folder)) return 'La carpeta de respaldos no es válida.'
  try {
    fs.mkdirSync(folder, { recursive: true })
    const probe = path.join(folder, `.prueba-${process.pid}`)
    fs.writeFileSync(probe, 'ok')
    fs.unlinkSync(probe)
    return null
  } catch {
    return `No se puede escribir en la carpeta de respaldos (${folder}). Revisa que exista y tenga permiso.`
  }
}

function validatePassword(password: string): void {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
    throw new HttpError(
      400,
      `La contraseña de respaldos debe tener al menos ${PASSWORD_MIN} caracteres.`
    )
  }
}

/**
 * Primera configuración: crea la DEK y la guarda cifrada con la contraseña y con
 * el código de la etiqueta. Main guarda la DEK protegida para los respaldos automáticos.
 */
export async function setupBackups(opts: {
  password: string
  recoveryCode: string
  folder?: string
}): Promise<void> {
  validatePassword(opts.password)
  const code = normalizeRecoveryCode(opts.recoveryCode)
  if (!code) throw new HttpError(400, 'El código de la etiqueta de recuperación no es válido.')
  const folder = opts.folder?.trim() || defaultFolder
  const folderError = checkFolder(folder)
  if (folderError) throw new HttpError(400, folderError)

  const dek = newDataKey()
  const wraps = [
    await wrapKey(dek, opts.password, 'password'),
    await wrapKey(dek, code, 'recovery')
  ]
  await setInternal('backupKeys', wraps)
  await setInternal('backup', { folder } satisfies BackupConfig)
  dataKey = dek
  onNewKey(dek)
}

function requireKey(): Buffer {
  if (!dataKey) {
    throw new HttpError(
      409,
      'Los respaldos no están listos en esta PC. Configúralos en Configuración → Respaldos.',
      {
        code: 'BACKUP_NOT_READY'
      }
    )
  }
  return dataKey
}

async function replaceWrap(kind: KeyWrap['kind'], secret: string): Promise<void> {
  const dek = requireKey()
  const wraps = (await getWraps()).filter((w) => w.kind !== kind)
  wraps.push(await wrapKey(dek, secret, kind))
  await setInternal('backupKeys', wraps)
}

/**
 * Esta PC perdió la llave guardada (por ejemplo, Windows cambió el perfil):
 * con la contraseña o la etiqueta se vuelve a sacar y se guarda otra vez.
 */
export async function unlockStoredKey(secret: string): Promise<void> {
  const code = normalizeRecoveryCode(secret)
  const secrets = code ? [secret, code] : [secret]
  for (const wrap of await getWraps()) {
    for (const s of secrets) {
      const dek = await unwrapKey(wrap, s)
      if (dek) {
        dataKey = dek
        onNewKey(dek)
        return
      }
    }
  }
  throw new HttpError(400, 'La contraseña o el código no coinciden.')
}

export async function changeBackupPassword(password: string): Promise<void> {
  validatePassword(password)
  await replaceWrap('password', password)
}

/** Etiqueta nueva: el código anterior deja de abrir los respaldos NUEVOS (los viejos siguen igual). */
export async function replaceRecoveryWrap(normalizedCode: string): Promise<void> {
  await replaceWrap('recovery', normalizedCode)
}

export async function setFolder(folder: string): Promise<void> {
  const error = checkFolder(folder)
  if (error) throw new HttpError(400, error)
  const config = await getConfig()
  if (!config) throw new HttpError(409, 'Primero configura los respaldos.')
  await setInternal('backup', { ...config, folder } satisfies BackupConfig)
}

function stamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export function listBackupFiles(
  folder: string
): Array<{ name: string; path: string; date: Date; size: number }> {
  if (!folder || !fs.existsSync(folder)) return []
  return fs
    .readdirSync(folder)
    .filter((n) => n.endsWith(EXT))
    .map((name) => {
      const full = path.join(folder, name)
      const st = fs.statSync(full)
      return { name, path: full, date: dateFromName(name) ?? st.mtime, size: st.size }
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime())
}

function applyRetention(folder: string): void {
  const files = listBackupFiles(folder)
  const keep = selectToKeep(files)
  for (const f of files) {
    if (!keep.has(f.name)) {
      try {
        fs.unlinkSync(f.path)
      } catch (err) {
        console.warn(
          '[respaldo] No se pudo borrar un respaldo viejo:',
          err instanceof Error ? err.message : err
        )
      }
    }
  }
}

function tmpDir(): string {
  const dir = path.join(dataDir, 'tmp')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function removeQuiet(file: string): void {
  try {
    fs.rmSync(file, { force: true })
  } catch {
    // no importa
  }
}

export type BackupKind = 'auto' | 'manual' | 'shutdown' | 'setup'

async function doBackup(kind: BackupKind): Promise<{ ok: boolean; file?: string; error?: string }> {
  const device = getPrincipalName()
  let file: string | undefined
  const tmpCopy = path.join(tmpDir(), `copia-${Date.now()}.db`)
  const tmpCheck = `${tmpCopy}.revisar`
  try {
    const dek = requireKey()
    const config = await getConfig()
    if (!config) throw new HttpError(409, 'Los respaldos no están configurados.')
    const folderError = checkFolder(config.folder)
    if (folderError) throw new Error(folderError)
    const wraps = await getWraps()
    dirty = false

    // 1. Copia consistente con el mismo SQLite de Prisma (nunca con otra copia de SQLite)
    await prisma.$executeRawUnsafe(`VACUUM INTO '${tmpCopy.replace(/'/g, "''")}'`)
    const checked = await verifyDatabaseCopy(tmpCopy)
    if (!checked.ok) throw new Error(checked.error)

    // 2. Cifrar y escribir de forma atómica
    const now = new Date()
    const header: BackupHeader = {
      v: 1,
      app: 'chentel',
      createdAt: now.toISOString(),
      device,
      businessName: (await getSettings()).businessName,
      ...checked.summary,
      wraps
    }
    const encrypted = await encryptBackup(fs.readFileSync(tmpCopy), dek, header)
    // Nunca sobrescribir: dos respaldos en el mismo segundo llevan -2, -3…
    const base = `chentel-${stamp(now)}`
    file = path.join(config.folder, base + EXT)
    for (let n = 2; fs.existsSync(file); n++) file = path.join(config.folder, `${base}-${n}${EXT}`)
    writeFileDurable(file, encrypted)

    // 3. Verificar lo que quedó en disco: descifrar, revisar y comparar
    fs.writeFileSync(tmpCheck, await decryptBackup(fs.readFileSync(file), dek))
    const verified = await verifyDatabaseCopy(tmpCheck)
    if (!verified.ok || verified.summary.notes !== checked.summary.notes) {
      throw new Error(verified.ok ? 'La copia guardada no coincide con la base.' : verified.error)
    }

    await prisma.backupLog.create({
      data: {
        kind,
        file: path.basename(file),
        sizeBytes: encrypted.length,
        notes: checked.summary.notes,
        ok: true,
        verified: true,
        device
      }
    })
    applyRetention(config.folder)
    console.log(
      `[respaldo] Listo y verificado: ${path.basename(file)} (${checked.summary.notes} notas)`
    )
    return { ok: true, file: path.basename(file) }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    console.error('[respaldo] Falló:', error)
    dirty = true
    if (file) removeQuiet(file)
    await prisma.backupLog
      .create({ data: { kind, ok: false, error: error.slice(0, 500), device } })
      .catch(() => undefined)
    if (err instanceof HttpError) throw err
    return { ok: false, error }
  } finally {
    removeQuiet(tmpCopy)
    removeQuiet(tmpCheck)
  }
}

/** Un respaldo a la vez: si ya hay uno corriendo, se espera ese. */
export function runBackup(
  kind: BackupKind
): Promise<{ ok: boolean; file?: string; error?: string }> {
  if (running) return running as Promise<{ ok: boolean; file?: string; error?: string }>
  const p = doBackup(kind).finally(() => {
    running = null
  })
  running = p
  return p
}

export function isRunning(): boolean {
  return running !== null
}

async function lastOk(): Promise<{ createdAt: Date } | null> {
  return prisma.backupLog.findFirst({
    where: { ok: true, kind: { not: 'remote-copy' } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true }
  })
}

async function dueIn(maxAgeMs: number): Promise<boolean> {
  if (!dataKey || !(await isConfigured())) return false
  const last = await lastOk()
  return !last || Date.now() - last.createdAt.getTime() > maxAgeMs
}

/** Programa los respaldos automáticos. */
export function startScheduler(initialDelayMs = 60_000): void {
  stopScheduler()
  const first = setTimeout(() => {
    void dueIn(OPEN_AFTER_MS).then((due) => {
      if (due) void runBackup('auto')
    })
  }, initialDelayMs)
  first.unref?.()
  checkTimer = setInterval(() => {
    void dueIn(EVERY_MS).then((due) => {
      if (due) void runBackup('auto')
    })
  }, CHECK_EVERY_MS)
  checkTimer.unref?.()
}

export function stopScheduler(): void {
  if (checkTimer) clearInterval(checkTimer)
  checkTimer = null
}

/** Al cerrar: si hubo cambios desde el último respaldo, se hace uno (máx. 20 s). */
export async function backupOnShutdown(): Promise<void> {
  if (!dirty || !dataKey || !(await isConfigured())) {
    if (running) await running.catch(() => undefined)
    return
  }
  await Promise.race([runBackup('shutdown'), new Promise((r) => setTimeout(r, 20_000))])
}

export async function backupStatus(): Promise<{
  configured: boolean
  keyReady: boolean
  folder: string | null
  defaultFolder: string
  folderError: string | null
  running: boolean
  stale: boolean
  passwordMin: number
  last: unknown
  lastOk: unknown
  remoteCopy: unknown
  files: Array<{ name: string; date: string; size: number }>
}> {
  const config = await getConfig()
  const configured = await isConfigured()
  const [last, ok, remoteCopy] = await Promise.all([
    prisma.backupLog.findFirst({
      where: { kind: { not: 'remote-copy' } },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.backupLog.findFirst({
      where: { ok: true, kind: { not: 'remote-copy' } },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.backupLog.findFirst({
      where: { kind: 'remote-copy', ok: true },
      orderBy: { createdAt: 'desc' }
    })
  ])
  const folderError = config ? checkFolder(config.folder) : null
  return {
    configured,
    keyReady: dataKey !== null,
    folder: config?.folder ?? null,
    defaultFolder,
    folderError,
    running: isRunning(),
    stale: configured && (!ok || Date.now() - ok.createdAt.getTime() > STALE_MS),
    passwordMin: PASSWORD_MIN,
    last,
    lastOk: ok,
    remoteCopy,
    files: config
      ? listBackupFiles(config.folder)
          .slice(0, 30)
          .map((f) => ({ name: f.name, date: f.date.toISOString(), size: f.size }))
      : []
  }
}

/** El respaldo más nuevo (para que la otra PC guarde su copia diaria). */
export async function latestBackupFile(): Promise<{
  name: string
  path: string
  size: number
} | null> {
  const config = await getConfig()
  if (!config) return null
  return listBackupFiles(config.folder)[0] ?? null
}

/** Ruta de un respaldo por nombre (solo dentro de la carpeta configurada). */
export async function backupFilePath(name: string): Promise<string | null> {
  const config = await getConfig()
  if (!config || !dateFromName(name)) return null
  const full = path.join(config.folder, name)
  return fs.existsSync(full) ? full : null
}
