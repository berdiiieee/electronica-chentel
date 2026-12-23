import type { ComponentProps, ReactElement } from 'react'
import { CircleAlert, CircleCheck, Download, FileDown, Info, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSystem } from '@/lib/system'
import { InstallUpdateButton } from '@/components/update/InstallUpdateButton'
import {
  checkForUpdateWithFeedback,
  useUpdateInfo,
  type UpdateState
} from '@/components/update/use-update'
import { RELEASES_URL } from '@/components/update/UpdateError'
import {
  SettingsGroup,
  SettingsLinkRow,
  SettingsLoading,
  SettingsRow,
  SettingsStatus
} from './rows'

function when(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const time = d.toLocaleTimeString('es-MX', { timeStyle: 'short' })
  if (d.toDateString() === new Date().toDateString()) return `hoy, ${time}`
  return d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
}

type StatusProps = Pick<
  ComponentProps<typeof SettingsStatus>,
  'icon' | 'tone' | 'spin' | 'title' | 'progress'
> & { text: string; detail?: string }

/** Lo que se dice en grande según cómo va la actualización */
function describe(state: UpdateState): StatusProps {
  switch (state.status) {
    case 'off':
      return { icon: Info, title: 'Aquí no se buscan versiones nuevas', text: state.reason }
    case 'checking':
      return {
        icon: RotateCw,
        spin: true,
        title: 'Buscando versión nueva…',
        text: 'Tarda unos segundos.'
      }
    case 'downloading':
      return {
        icon: Download,
        title: `Bajando la versión ${state.version}… ${state.percent}%`,
        text: 'Puedes seguir trabajando mientras se baja.',
        progress: state.percent
      }
    case 'ready':
      return {
        icon: CircleCheck,
        tone: 'success',
        title: `La versión ${state.version} ya se bajó`,
        text: 'Se instala sola al cerrar el programa (Windows pregunta si permites cambios: dale “Sí”).'
      }
    case 'installing':
      return {
        icon: RotateCw,
        spin: true,
        title: `Instalando la versión ${state.version}…`,
        text: 'El programa se cierra y se abre solo.'
      }
    case 'error':
      return {
        icon: CircleAlert,
        tone: 'warning',
        title: 'No se pudo actualizar',
        text: state.message,
        detail: state.detail
      }
    case 'idle':
      return state.upToDate
        ? {
            icon: CircleCheck,
            tone: 'success',
            title: 'Ya tienes la versión más nueva',
            text: `Última revisión: ${when(state.lastCheck)}`
          }
        : {
            icon: RotateCw,
            title: 'Todavía no se ha buscado',
            text: 'Se revisa sola un minuto después de abrir el programa y cada 4 horas.'
          }
  }
}

/** Versión instalada en esta PC y actualización automática (como Windows Update). */
export function UpdateCard(): ReactElement {
  const update = useUpdateInfo()
  const { info } = useSystem()
  if (!update) return <SettingsLoading />
  const { state, current } = update
  const { text, detail, ...status } = describe(state)
  const canCheck = state.status === 'idle' || state.status === 'error'

  return (
    <SettingsGroup>
      <SettingsStatus
        id="opt-version"
        {...status}
        description={
          <>
            Esta PC tiene la versión <span className="font-semibold">{current}</span>
            {text && <span className="block">{text}</span>}
            {/* El error tal cual, para quien da soporte */}
            {detail && <span className="block text-sm break-words">Detalle: {detail}</span>}
          </>
        }
      >
        {canCheck && (
          <Button onClick={() => void checkForUpdateWithFeedback()}>
            <RotateCw aria-hidden /> Buscar versión nueva
          </Button>
        )}
        {state.status === 'ready' && (
          <InstallUpdateButton version={state.version} isPrincipal={info?.mode === 'principal'} />
        )}
      </SettingsStatus>
      <SettingsRow
        icon={Info}
        title="Se actualiza sola"
        description="Las versiones nuevas se bajan de internet y se instalan al cerrar el programa. Nunca se reinicia solo."
      />
      <SettingsLinkRow
        icon={FileDown}
        title="Bajar el instalador a mano"
        description="Por si la actualización sola no funciona. Se abre en el navegador."
        href={RELEASES_URL}
      />
    </SettingsGroup>
  )
}
