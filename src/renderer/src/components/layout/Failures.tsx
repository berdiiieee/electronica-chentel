import { Component, type ReactElement, type ReactNode } from 'react'
import { useLocation, useNavigate, useRouteError } from 'react-router-dom'
import { RotateCw, TriangleAlert } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import { pageClass } from './page-layout'
import { StatusScreen } from './StatusScreen'

/** La falla tal cual, para quien dé soporte */
const detailOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/**
 * Una pantalla falló: se dice en su lugar y el menú sigue a la mano, para poder seguir
 * trabajando en otra. (Sin esto saldría una página en inglés, para programadores.)
 */
export function PageFailed(): ReactElement {
  const error = useRouteError()
  const navigate = useNavigate()
  const location = useLocation()
  return (
    <div className={pageClass('detail')}>
      <InfoBar
        tone="error"
        title="Esta pantalla falló."
        action={
          <Button
            variant="outline"
            onClick={() => navigate(location, { replace: true, state: location.state })}
          >
            <RotateCw aria-hidden /> Abrirla otra vez
          </Button>
        }
        details={
          <p className="font-mono text-sm break-words text-muted-foreground">{detailOf(error)}</p>
        }
      >
        Lo que ya estaba guardado no se perdió. Ábrela otra vez o sigue en otra desde el menú.
      </InfoBar>
    </div>
  )
}

/** Falló algo más que una pantalla (el menú, el encabezado): solo queda abrirlo de nuevo */
function AppFailed({ error }: Readonly<{ error: unknown }>): ReactElement {
  return (
    <StatusScreen
      icon={TriangleAlert}
      tone="error"
      title="El programa falló"
      actions={
        <Button size="lg" onClick={() => window.location.reload()}>
          <RotateCw aria-hidden /> Abrir de nuevo
        </Button>
      }
    >
      <p>
        Lo que ya estaba guardado no se perdió. Ábrelo de nuevo y, si vuelve a pasar, avisa al
        encargado.
      </p>
      <p className="rounded-lg bg-muted px-4 py-2 font-mono text-sm break-words text-muted-foreground">
        {detailOf(error)}
      </p>
    </StatusScreen>
  )
}

export function LayoutFailed(): ReactElement {
  return <AppFailed error={useRouteError()} />
}

/** Lo que está fuera de las pantallas: el arranque, el asistente, el teclado del PIN */
export class AppErrorBoundary extends Component<
  Readonly<{ children: ReactNode }>,
  { failed: boolean; error: unknown }
> {
  state = { failed: false, error: null as unknown }

  static getDerivedStateFromError(error: unknown): { failed: boolean; error: unknown } {
    return { failed: true, error }
  }

  render(): ReactNode {
    return this.state.failed ? <AppFailed error={this.state.error} /> : this.props.children
  }
}
