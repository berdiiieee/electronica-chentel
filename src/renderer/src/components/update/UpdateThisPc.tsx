import type { ReactElement } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InstallUpdateButton } from './InstallUpdateButton'
import { useUpdateInfo } from './use-update'
import { UpdateError } from './UpdateError'

/**
 * "Actualizar esta PC" (pantalla de versiones distintas cuando esta PC quedó atrás,
 * o cuando la base es de una versión más nueva). Busca, baja y ofrece instalar.
 */
export function UpdateThisPc({
  principalName,
  isPrincipal
}: Readonly<{ principalName?: string; isPrincipal: boolean }>): ReactElement | null {
  const update = useUpdateInfo()
  if (!update) return null
  const { state } = update

  const message = (text: string): ReactElement => (
    <p className="text-lg text-muted-foreground">{text}</p>
  )

  switch (state.status) {
    case 'off':
      return message(state.reason)
    case 'checking':
      return (
        <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Buscando la versión nueva…
        </p>
      )
    case 'downloading':
      return (
        <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Bajando la versión {state.version}
          … {state.percent}%
        </p>
      )
    case 'ready':
      return (
        <div>
          <InstallUpdateButton version={state.version} isPrincipal={isPrincipal} size="lg" />
        </div>
      )
    case 'installing':
      return message(
        `Instalando la versión ${state.version}… El programa se cierra y se abre solo.`
      )
    default:
      return (
        <div className="flex flex-col items-start gap-4">
          {state.status === 'error' && (
            <UpdateError message={state.message} detail={state.detail} large />
          )}
          {state.status === 'idle' &&
            state.upToDate &&
            message(
              principalName
                ? `No hay una versión publicada más nueva que la de esta PC. Pide que publiquen la versión que tiene la PC ${principalName}.`
                : 'No hay una versión publicada más nueva que la de esta PC.'
            )}
          <Button size="lg" onClick={() => void window.chentel.checkForUpdate()}>
            <Download aria-hidden /> Actualizar esta PC
          </Button>
        </div>
      )
  }
}
