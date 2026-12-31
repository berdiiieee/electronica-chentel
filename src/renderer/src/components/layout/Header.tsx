import { Fragment, type ReactElement } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { WhatsAppStatus } from './WhatsAppStatus'
import { UpdateStatus } from './UpdateStatus'
import { ActivityBar, ActivityText } from './ActivityIndicator'
import { useVisibleActivity } from './use-visible-activity'
import { AdminIndicator } from '@/components/admin/PinProvider'
import { GO_BACK } from '@/lib/list-place'
import { useCrumbs, type Crumb } from '@/lib/breadcrumb'

const pageTitles: Record<string, string> = {
  '/clients': 'Clientes',
  '/notes': 'Notas',
  '/products': 'Mis productos',
  '/partes': 'Partes',
  '/labels': 'Etiquetas',
  '/stats': 'Estadísticas',
  '/settings': 'Configuración'
}

function defaultCrumbs(pathname: string): Crumb[] {
  const title = pageTitles[pathname]
  if (title) return [{ label: title }]
  if (pathname === '/notes/new') return [{ label: 'Notas', to: '/notes' }, { label: 'Nueva nota' }]
  if (/^\/notes\/.+/.test(pathname))
    return [{ label: 'Notas', to: '/notes' }, { label: 'Detalle de nota' }]
  if (/^\/clients\/.+/.test(pathname))
    return [{ label: 'Clientes', to: '/clients' }, { label: 'Ficha del cliente' }]
  return [{ label: 'Electrónica Chentel' }]
}

/**
 * Encabezado como el de la Configuración de Windows 11: el título grande con la ruta
 * ("← Notas › ID-1012", se puede regresar con clic) y, a la derecha, el estado del sistema:
 * lo que se está haciendo, la versión, el encargado y WhatsApp. Si la ventana es angosta,
 * esos avisos se reducen a su ícono (el texto queda al pasar el mouse).
 */
export function Header(): ReactElement {
  const { pathname } = useLocation()
  const crumbs = useCrumbs() ?? defaultCrumbs(pathname)
  const activity = useVisibleActivity()
  // Con a dónde regresar ("Notas › ID-1012"), la flecha va junto a la ruta
  const back = crumbs.length > 1 ? crumbs.findLast((c) => c.to) : undefined

  return (
    <header className="@container/header relative flex h-16 shrink-0 short:h-12 items-center gap-4 px-8">
      {back?.to && (
        <Link
          to={back.to}
          state={GO_BACK}
          title={`Regresar a ${back.label} (Esc)`}
          aria-label={`Regresar a ${back.label}`}
          data-back-key
          className="-mr-2 -ml-2 flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
      )}
      <h1 className="flex min-w-0 items-center gap-2 font-display text-[1.65rem] font-semibold tracking-tight text-foreground">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <Fragment key={`${i}-${c.label}`}>
              {last ? (
                <span className="truncate">{c.label}</span>
              ) : c.to ? (
                <Link
                  to={c.to}
                  state={GO_BACK}
                  className="shrink-0 rounded-md text-muted-foreground transition-colors hover:text-foreground"
                >
                  {c.label}
                </Link>
              ) : (
                <span className="shrink-0 text-muted-foreground">{c.label}</span>
              )}
              {!last && (
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              )}
            </Fragment>
          )
        })}
      </h1>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <ActivityText text={activity} />
        <UpdateStatus />
        <AdminIndicator />
        <WhatsAppStatus />
      </div>
      <ActivityBar active={!!activity} />
    </header>
  )
}
