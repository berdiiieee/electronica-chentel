import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useLiveRefresh, useSystem } from '@/lib/system'

export interface BackupLogEntry {
  id: string
  kind: string
  file: string | null
  sizeBytes: number | null
  ok: boolean
  verified: boolean
  error: string | null
  device: string | null
  createdAt: string
}

export interface BackupStatus {
  configured: boolean
  keyReady: boolean
  folder: string | null
  defaultFolder: string
  folderError: string | null
  running: boolean
  stale: boolean
  passwordMin: number
  last: BackupLogEntry | null
  lastOk: BackupLogEntry | null
  remoteCopy: BackupLogEntry | null
  files: Array<{ name: string; date: string; size: number }>
}

/** Estado de los respaldos de la PC principal, al día (eventos + cada 5 min). */
export function useBackupStatus(): {
  status: BackupStatus | null
  /** Por qué no se pudo saber (vacío si todo va bien) */
  error: string
  reload: () => void
} {
  const { connection } = useSystem()
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [error, setError] = useState('')
  const ready = connection?.status === 'ready'

  const reload = useCallback(() => {
    api<BackupStatus>('/backup/status', { quiet: true })
      .then((s) => {
        setStatus(s)
        setError('')
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'No se pudo revisar los respaldos')
      )
  }, [])

  useEffect(() => {
    if (!ready) return
    reload()
    const timer = setInterval(reload, 5 * 60_000)
    return () => clearInterval(timer)
  }, [ready, reload])
  useLiveRefresh(['BackupLog', 'Setting'], reload)

  return { status, error, reload }
}

/** Qué hay que arreglar, en palabras simples (null si todo está bien). */
export function backupProblem(s: BackupStatus | null): string | null {
  if (!s) return null
  if (!s.configured) return 'Los respaldos no están activados.'
  if (!s.keyReady)
    return 'Los respaldos están detenidos en esta PC: falta escribir la contraseña de respaldos.'
  if (s.folderError) return `No se pueden guardar los respaldos: ${s.folderError}`
  if (s.stale)
    return s.lastOk
      ? 'Hace más de un día que no hay un respaldo bueno.'
      : 'Todavía no hay un respaldo bueno.'
  return null
}
