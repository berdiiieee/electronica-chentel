import type { ReactElement } from 'react'
import { ArrowUpCircle } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { useSystem } from '@/lib/system'
import { InstallUpdateButton } from './InstallUpdateButton'
import { useUpdateInfo } from './use-update'

/**
 * Aviso arriba de todas las pantallas cuando ya se bajó una versión nueva (barra de estado
 * como la de Windows Update). Se instala sola al cerrar el programa, o antes con el botón.
 */
export function UpdateBanner(): ReactElement | null {
  const update = useUpdateInfo()
  const { info } = useSystem()
  const state = update?.state
  if (state?.status !== 'ready' && state?.status !== 'installing') return null

  return (
    <div className="px-8 pb-2">
      <InfoBar
        tone="success"
        icon={<ArrowUpCircle />}
        title={state.status === 'installing' ? 'Instalando' : 'Versión nueva lista'}
        action={
          state.status === 'ready' && (
            <InstallUpdateButton version={state.version} isPrincipal={info?.mode === 'principal'} />
          )
        }
      >
        {state.status === 'installing'
          ? `Instalando la versión ${state.version}… El programa se cierra y se abre solo.`
          : `Hay una versión nueva del programa (${state.version}). Se instala sola al cerrar el programa; Windows pregunta si permites cambios: dale “Sí”.`}
      </InfoBar>
    </div>
  )
}
