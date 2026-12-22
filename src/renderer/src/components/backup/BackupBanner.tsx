import type { ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSystem } from '@/lib/system'
import { backupProblem, useBackupStatus } from './use-backup-status'

/**
 * Aviso arriba de todas las pantallas cuando los respaldos tienen un problema.
 * En la otra PC solo avisa si la principal lleva más de un día sin respaldo bueno.
 */
export function BackupBanner(): ReactElement | null {
  const { info } = useSystem()
  const { status } = useBackupStatus()
  const navigate = useNavigate()
  const problem = backupProblem(status)
  if (!problem || !status) return null
  const principal = info?.mode === 'principal'
  if (!principal && !status.stale) return null

  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b-2 border-warning bg-amber-50 px-6 py-2.5 text-lg font-semibold"
    >
      <AlertTriangle className="size-6 shrink-0 text-warning" aria-hidden />
      <span className="flex-1">
        {principal ? problem : `Respaldos de la PC principal: ${problem} Avisa al encargado.`}
      </span>
      {principal && (
        <Button
          variant="outline"
          onClick={() => navigate('/settings', { state: { focus: 'respaldos' } })}
        >
          Ver respaldos
        </Button>
      )}
    </div>
  )
}
