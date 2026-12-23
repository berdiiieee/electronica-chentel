import type { ReactElement } from 'react'
import { ArrowUpCircle } from 'lucide-react'
import { useSystem } from '@/lib/system'
import { InstallUpdateButton } from './InstallUpdateButton'
import { useUpdateInfo } from './use-update'

/**
 * Aviso arriba de todas las pantallas cuando ya se bajó una versión nueva.
 * Se instala sola al cerrar el programa, o antes con el botón.
 */
export function UpdateBanner(): ReactElement | null {
  const update = useUpdateInfo()
  const { info } = useSystem()
  const state = update?.state
  if (state?.status !== 'ready' && state?.status !== 'installing') return null

  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b-2 border-emerald-300 bg-emerald-50 px-6 py-2.5 text-lg font-semibold"
    >
      <ArrowUpCircle className="size-6 shrink-0 text-emerald-700" aria-hidden />
      <span className="flex-1">
        {state.status === 'installing'
          ? `Instalando la versión ${state.version}… El programa se cierra y se abre solo.`
          : `Hay una versión nueva del programa (${state.version}). Se instala sola al cerrar el programa; Windows pregunta si permites cambios: dale “Sí”.`}
      </span>
      {state.status === 'ready' && (
        <InstallUpdateButton version={state.version} isPrincipal={info?.mode === 'principal'} />
      )}
    </div>
  )
}
