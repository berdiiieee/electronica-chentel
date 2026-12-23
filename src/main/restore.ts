import fs from 'fs'
import path from 'path'
import {
  BackupFormatError,
  decryptBackup,
  readBackupHeader,
  readBackupHeaderFromPath,
  unlockBackupKey,
  verifyDatabaseCopy,
  type BackupHeader,
  type BackupSummary
} from '../../server/src/lib/backup-format'
import { normalizeRecoveryCode } from '../../server/src/lib/secret-hash'
import { assertNotNewer } from '../../server/src/db/migrate'

/**
 * Restaurar un respaldo .chbk (lo hace main porque hay que detener el servidor
 * y reemplazar el archivo de la base). Pasos: leer el encabezado → abrirlo con
 * la contraseña o la etiqueta → descifrar a un archivo temporal y revisarlo →
 * (con confirmación) reemplazar la base.
 */
export interface BackupInfo {
  file: string
  name: string
  createdAt: string
  device: string
  businessName: string
  notes: number
  clients: number
  lastFolio: string | null
}

export interface PendingRestore {
  info: BackupInfo
  dek: Buffer
  tempDb: string
  summary: BackupSummary
}

function infoOf(file: string, h: BackupHeader): BackupInfo {
  return {
    file,
    name: path.basename(file),
    createdAt: h.createdAt,
    device: h.device,
    businessName: h.businessName,
    notes: h.notes,
    clients: h.clients,
    lastFolio: h.lastFolio
  }
}

export function inspectBackup(file: string): BackupInfo {
  return infoOf(file, readBackupHeaderFromPath(file))
}

export async function unlockBackup(
  file: string,
  secret: string,
  tmpDir: string,
  /** Migraciones que trae este programa: un respaldo de una versión más nueva no se restaura */
  migrationsDir: string
): Promise<PendingRestore> {
  const data = fs.readFileSync(file)
  const header = readBackupHeader(data)
  const secrets = [secret, normalizeRecoveryCode(secret) ?? ''].filter(Boolean)
  const dek = await unlockBackupKey(header, secrets)
  if (!dek) {
    throw new BackupFormatError(
      'La contraseña o el código no abren este respaldo. Revisa mayúsculas y minúsculas de la contraseña, o usa el código de la etiqueta.'
    )
  }
  fs.mkdirSync(tmpDir, { recursive: true })
  const tempDb = path.join(tmpDir, 'restaurar.db')
  fs.writeFileSync(tempDb, await decryptBackup(data, dek))
  const check = await verifyDatabaseCopy(tempDb)
  if (!check.ok) {
    fs.rmSync(tempDb, { force: true })
    throw new BackupFormatError(`El respaldo se abrió pero la base no está bien: ${check.error}`)
  }
  try {
    assertNotNewer(tempDb, migrationsDir)
  } catch (err) {
    fs.rmSync(tempDb, { force: true })
    throw err
  }
  return { info: infoOf(file, header), dek, tempDb, summary: check.summary }
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

/**
 * Reemplaza la base con la del respaldo. La actual se guarda antes en
 * antes-de-restaurar/ (nunca se borra). El servidor debe estar detenido.
 */
export function swapDatabase(
  pending: PendingRestore,
  dbPath: string,
  dataDir: string
): string | null {
  let saved: string | null = null
  if (fs.existsSync(dbPath)) {
    const dir = path.join(dataDir, 'antes-de-restaurar')
    fs.mkdirSync(dir, { recursive: true })
    saved = path.join(dir, `chentel-${stamp()}.db`)
    fs.copyFileSync(dbPath, saved)
  }
  for (const extra of ['-wal', '-shm', '-journal']) fs.rmSync(dbPath + extra, { force: true })
  fs.renameSync(pending.tempDb, dbPath)
  return saved
}
