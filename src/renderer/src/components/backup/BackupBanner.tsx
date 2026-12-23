import type { ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { InfoBar } from '@/components/common/InfoBar'
import { useCrumbs } from '@/lib/breadcrumb'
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
  const inBackups = useCrumbs()?.at(-1)?.id === 'backups'
  const problem = backupProblem(status)
  if (!problem || !status) return null
  // En Configuración › Respaldos ya se ve (y el botón no llevaría a ningún lado)
  if (inBackups) return null
  const principal = info?.mode === 'principal'
  if (!principal && !status.stale) return null

  return (
    <div className="px-8 pb-2">
      <InfoBar
        tone="warning"
        title="Respaldos"
        action={
          principal && (
            <Button
              variant="outline"
              onClick={() => navigate('/settings', { state: { focus: 'respaldos' } })}
            >
              Ver respaldos
            </Button>
          )
        }
      >
        {principal ? problem : `Respaldos de la PC principal: ${problem} Avisa al encargado.`}
      </InfoBar>
    </div>
  )
}
