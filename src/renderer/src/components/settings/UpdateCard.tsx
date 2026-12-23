import type { ReactElement } from 'react'
import { CheckCircle2, Loader2, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSystem } from '@/lib/system'
import { InstallUpdateButton } from '@/components/update/InstallUpdateButton'
import { useUpdateInfo } from '@/components/update/use-update'
import { UpdateError } from '@/components/update/UpdateError'
import { SettingsCard } from './SettingsCard'

function when(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
}

/** Versión instalada en esta PC y actualización automática. */
export function UpdateCard(): ReactElement {
  const update = useUpdateInfo()
  const { info } = useSystem()
  const state = update?.state

  let status: ReactElement | null = null
  if (state) {
    switch (state.status) {
      case 'off':
        status = <p className="text-base text-muted-foreground">{state.reason}</p>
        break
      case 'checking':
        status = (
          <p className="flex items-center gap-2 text-base">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Buscando versión nueva…
          </p>
        )
        break
      case 'downloading':
        status = (
          <p className="flex items-center gap-2 text-base">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Bajando la versión{' '}
            {state.version}… {state.percent}%
          </p>
        )
        break
      case 'ready':
        status = (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-base font-semibold">
              La versión {state.version} ya se bajó. Se instala sola al cerrar el programa (Windows
              pregunta si permites cambios: dale “Sí”).
            </p>
            <InstallUpdateButton version={state.version} isPrincipal={info?.mode === 'principal'} />
          </div>
        )
        break
      case 'installing':
        status = <p className="text-base font-semibold">Instalando la versión {state.version}…</p>
        break
      case 'error':
        status = <UpdateError message={state.message} detail={state.detail} />
        break
      case 'idle':
        status = state.upToDate ? (
          <p className="flex items-center gap-2 text-base">
            <CheckCircle2 className="size-5 text-emerald-600" aria-hidden /> Es la versión más nueva
            (revisado {when(state.lastCheck)}).
          </p>
        ) : (
          <p className="text-base text-muted-foreground">
            Se revisa sola al abrir el programa y cada 4 horas.
          </p>
        )
        break
    }
  }

  const canCheck = state?.status === 'idle' || state?.status === 'error'

  return (
    <SettingsCard
      title="Versión del programa"
      description="Las versiones nuevas se bajan solas de internet y se instalan al cerrar el programa. Nunca se reinicia solo."
    >
      <div className="flex flex-col gap-4">
        <p className="text-lg">
          Esta PC tiene la versión <span className="font-bold">{update?.current ?? '…'}</span>
        </p>
        {status}
        {canCheck && (
          <div>
            <Button variant="outline" onClick={() => void window.chentel.checkForUpdate()}>
              <RotateCw aria-hidden /> Buscar versión nueva
            </Button>
          </div>
        )}
      </div>
    </SettingsCard>
  )
}
