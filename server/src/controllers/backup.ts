import fs from 'fs'
import { Request, Response } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { HttpError } from '../lib/errors'
import { parse } from '../lib/validate'
import { generateRecoveryCode, normalizeRecoveryCode } from '../lib/secret-hash'
import {
  backupStatus,
  changeBackupPassword,
  isConfigured,
  latestBackupFile,
  replaceRecoveryWrap,
  runBackup,
  setFolder,
  setupBackups,
  unlockStoredKey
} from '../services/backup'
import { isRecoveryCode, setRecoveryCode } from '../services/admin'
import { audit } from '../services/audit'
import { deviceOf } from '../middleware/auth'

export async function statusHandler(_req: Request, res: Response): Promise<void> {
  res.json(await backupStatus())
}

export async function setupHandler(req: Request, res: Response): Promise<void> {
  const data = parse(
    z.object({
      password: z.string({ required_error: 'Escribe la contraseña de respaldos' }),
      recoveryCode: z.string({
        required_error: 'Escribe el código de la etiqueta de recuperación'
      }),
      folder: z.string().optional()
    }),
    req.body
  )
  if (await isConfigured()) throw new HttpError(409, 'Los respaldos ya están configurados.')
  // Debe ser el código de la etiqueta que ya tienen: así una sola etiqueta sirve para todo
  if (!(await isRecoveryCode(data.recoveryCode))) {
    throw new HttpError(
      400,
      'El código no coincide con la etiqueta de recuperación. Revísalo letra por letra o haz una etiqueta nueva en Configuración → PIN del encargado.'
    )
  }
  await setupBackups(data)
  await audit({
    action: 'backup-setup',
    entity: 'backup',
    summary: 'Se configuraron los respaldos',
    device: deviceOf(req)
  })
  const first = await runBackup('setup')
  res.status(201).json({ configured: true, firstBackup: first })
}

export async function unlockHandler(req: Request, res: Response): Promise<void> {
  const { secret } = parse(
    z.object({
      secret: z.string({ required_error: 'Escribe la contraseña de respaldos' }).min(1).max(200)
    }),
    req.body
  )
  await unlockStoredKey(secret)
  const result = await runBackup('manual')
  res.json({ unlocked: true, backup: result })
}

export async function runHandler(_req: Request, res: Response): Promise<void> {
  const result = await runBackup('manual')
  if (!result.ok) throw new HttpError(500, `No se pudo respaldar: ${result.error}`)
  res.json(result)
}

export async function folderHandler(req: Request, res: Response): Promise<void> {
  const { folder } = parse(
    z.object({ folder: z.string({ required_error: 'Elige una carpeta' }).min(1) }),
    req.body
  )
  await setFolder(folder)
  await audit({
    action: 'backup-folder',
    entity: 'backup',
    summary: `Carpeta de respaldos: ${folder}`,
    device: deviceOf(req)
  })
  res.json(await backupStatus())
}

export async function passwordHandler(req: Request, res: Response): Promise<void> {
  const { password } = parse(
    z.object({ password: z.string({ required_error: 'Escribe la contraseña nueva' }) }),
    req.body
  )
  await changeBackupPassword(password)
  await audit({
    action: 'backup-password',
    entity: 'backup',
    summary: 'Se cambió la contraseña de respaldos',
    device: deviceOf(req)
  })
  // Los respaldos nuevos ya llevan la contraseña nueva
  void runBackup('manual')
  res.json({ changed: true })
}

/**
 * Etiqueta de recuperación nueva (por ejemplo, si se perdió la anterior). El
 * código nuevo sirve para el PIN y para los respaldos que se hagan desde ahora.
 * Se devuelve una sola vez.
 */
export async function newRecoveryHandler(req: Request, res: Response): Promise<void> {
  const code = generateRecoveryCode()
  if (await isConfigured()) await replaceRecoveryWrap(normalizeRecoveryCode(code)!)
  await setRecoveryCode(code)
  await audit({
    action: 'recovery-new',
    entity: 'system',
    summary: 'Se hizo una etiqueta de recuperación nueva',
    device: deviceOf(req)
  })
  if (await isConfigured()) void runBackup('manual')
  res.json({ code })
}

/** El respaldo más nuevo, ya cifrado (la otra PC lo guarda como copia diaria). */
export async function latestHandler(_req: Request, res: Response): Promise<void> {
  const latest = await latestBackupFile()
  if (!latest) throw new HttpError(404, 'Todavía no hay respaldos.')
  res.setHeader('Content-Type', 'application/octet-stream')
  res.setHeader('Content-Length', String(latest.size))
  res.setHeader('X-Backup-Name', latest.name)
  fs.createReadStream(latest.path).pipe(res)
}

export async function remoteCopyHandler(req: Request, res: Response): Promise<void> {
  const data = parse(
    z.object({ file: z.string().max(80), sizeBytes: z.number().int().nonnegative().optional() }),
    req.body
  )
  await prisma.backupLog.create({
    data: {
      kind: 'remote-copy',
      file: data.file,
      sizeBytes: data.sizeBytes ?? null,
      ok: true,
      device: deviceOf(req)
    }
  })
  res.status(201).json({ saved: true })
}

export async function restoredHandler(req: Request, res: Response): Promise<void> {
  const data = parse(
    z.object({ file: z.string().max(200), createdAt: z.string().max(40) }),
    req.body
  )
  await audit({
    action: 'backup-restore',
    entity: 'backup',
    summary: `Se restauró el respaldo ${data.file} (del ${data.createdAt})`,
    device: deviceOf(req)
  })
  res.json({ saved: true })
}
