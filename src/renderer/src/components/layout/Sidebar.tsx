import { useEffect, useState, type ReactElement } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  BellRing,
  ChartColumn,
  ClipboardList,
  Keyboard,
  Menu,
  Monitor,
  Package,
  PackagePlus,
  Plus,
  Settings,
  Tag,
  Users,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { HELP_KEY, SECTIONS } from '@/lib/shortcuts'
import { useSystem } from '@/lib/system'
import { useReminderCount } from '@/lib/use-reminder-count'
import { Kbd } from '@/components/common/Kbd'
import { RemindersDialog } from '@/components/notes/RemindersDialog'
import { useNavMode } from './use-nav-mode'

const ICONS: Record<(typeof SECTIONS)[number]['to'], LucideIcon> = {
  '/notes/new': Plus,
  '/notes': ClipboardList,
  '/clients': Users,
  '/products': PackagePlus,
  '/partes': Package,
  '/labels': Tag,
  '/stats': ChartColumn
}
/** "Nueva nota" es el botón rojo; lo demás va en el menú, en el orden de sus teclas */
const [NEW_NOTE, ...NAV] = SECTIONS

/**
 * Renglón del menú como en Windows 11: fondo suave y la rayita negra a la izquierda en
 * lo elegido. Sin espacio, solo el ícono (el nombre sale al pasar el mouse).
 */
function navClass(labels: boolean) {
  return ({ isActive }: { isActive: boolean }): string =>
    cn(
      'relative flex h-11 items-center gap-3 rounded-lg text-base transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40',
      labels ? 'px-3' : 'justify-center',
      isActive
        ? 'bg-primary-soft font-semibold text-foreground before:absolute before:top-1/2 before:left-0 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-primary'
        : 'font-medium text-foreground'
    )
}

/**
 * Menú de la izquierda (NavigationView de Windows 11). Con espacio va completo; si la
 * ventana es angosta (o con letra muy grande) se reduce a íconos, y el botón ☰ lo abre
 * encima mientras se elige. Con espacio, el ☰ lo reduce o lo agranda (se recuerda).
 */
export function Sidebar({ onHelp }: Readonly<{ onHelp: () => void }>): ReactElement {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const reminders = useReminderCount()
  const [showReminders, setShowReminders] = useState(false)
  const nav = useNavMode()
  const labels = nav.mode !== 'compact'
  const { close } = nav

  // Al cambiar de pantalla, el menú abierto encima se cierra
  useEffect(() => {
    const t = setTimeout(close, 0)
    return () => clearTimeout(t)
  }, [pathname, close])

  const remindTitle = `${reminders.remind} ${reminders.remind === 1 ? 'cliente no ha' : 'clientes no han'} pasado por su equipo listo`

  const panel = (
    <div
      className={cn(
        'flex h-full flex-col gap-1 bg-background',
        labels ? 'w-72' : 'w-[4.75rem]',
        nav.mode === 'overlay' &&
          'absolute inset-y-0 left-0 z-40 border-r border-black/10 shadow-xl'
      )}
    >
      {/* ☰ y el logo (el logo regresa a las notas) */}
      <div className={cn('flex h-16 shrink-0 items-center gap-1', labels ? 'px-3' : 'px-2.5')}>
        <button
          type="button"
          onClick={nav.toggle}
          title={labels ? 'Reducir el menú a íconos' : 'Abrir el menú'}
          aria-label={labels ? 'Reducir el menú a íconos' : 'Abrir el menú'}
          aria-expanded={labels}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <Menu className="size-5" aria-hidden />
        </button>
        {labels && (
          <button
            type="button"
            onClick={() => navigate('/notes')}
            title="Ir a las notas"
            aria-label="Electrónica Chentel: ir a las notas"
            className="flex h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-foreground">
              <Wrench className="size-4" aria-hidden />
            </span>
            <span className="leading-tight">
              <span className="block text-[0.65rem] font-bold tracking-[0.12em] text-muted-foreground">
                ELECTRÓNICA
              </span>
              <span className="block text-base font-extrabold tracking-tight text-brand">
                CHENTEL
              </span>
            </span>
          </button>
        )}
      </div>

      <PcCard labels={labels} />

      <div className={cn('pt-2 pb-3', labels ? 'px-3' : 'px-2.5')}>
        <button
          type="button"
          onClick={() => navigate(NEW_NOTE.to)}
          title={`${NEW_NOTE.label} (${NEW_NOTE.key})`}
          className={cn(
            'flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand font-bold text-brand-foreground transition-colors outline-none hover:bg-brand-hover focus-visible:ring-[3px] focus-visible:ring-ring/40',
            labels ? 'text-lg' : 'text-base'
          )}
        >
          <Plus className="size-6 shrink-0" strokeWidth={2.5} aria-hidden />
          <span className={labels ? undefined : 'sr-only'}>{NEW_NOTE.label}</span>
          {labels && <Kbd className="ml-1 border-white/40 text-current">{NEW_NOTE.key}</Kbd>}
        </button>
      </div>

      <nav
        className={cn('flex flex-1 flex-col gap-1 overflow-y-auto', labels ? 'px-3' : 'px-2.5')}
        aria-label="Secciones"
      >
        {NAV.map((item) => {
          const Icon = ICONS[item.to]
          return (
            <div key={item.to} className="relative">
              <NavLink
                to={item.to}
                end={item.to !== '/notes'}
                className={navClass(labels)}
                title={labels ? undefined : `${item.label} (${item.key})`}
              >
                <Icon className="size-5 shrink-0" aria-hidden />
                <span className={labels ? undefined : 'sr-only'}>{item.label}</span>
                {labels && <Kbd className="ml-auto">{item.key}</Kbd>}
              </NavLink>
              {/* Recordatorios: solo avisa; se mandan a mano desde la lista */}
              {item.to === '/notes' && reminders.remind > 0 && labels && (
                <button
                  type="button"
                  onClick={() => setShowReminders(true)}
                  title={remindTitle}
                  aria-label={`Recordatorios: ${reminders.remind}`}
                  className="absolute top-1/2 right-12 flex h-8 -translate-y-1/2 cursor-pointer items-center gap-1 rounded-full border border-blue-300 bg-blue-50 px-2.5 text-sm font-bold text-blue-800 transition-colors outline-none hover:bg-blue-100 focus-visible:ring-[3px] focus-visible:ring-ring/40"
                >
                  <BellRing className="size-4" aria-hidden />
                  {reminders.remind}
                </button>
              )}
            </div>
          )
        })}
        {/* Reducido a íconos, la campana va en su propio renglón para que se pueda tocar */}
        {reminders.remind > 0 && !labels && (
          <button
            type="button"
            onClick={() => setShowReminders(true)}
            title={remindTitle}
            aria-label={`Recordatorios: ${reminders.remind}`}
            className="relative flex h-11 cursor-pointer items-center justify-center rounded-lg text-blue-800 transition-colors outline-none hover:bg-blue-50 focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            <BellRing className="size-5" aria-hidden />
            <span className="absolute top-1 right-2 min-w-5 rounded-full bg-blue-600 px-1 text-center text-xs leading-5 font-bold text-white">
              {reminders.remind}
            </span>
          </button>
        )}
      </nav>

      {showReminders && (
        <RemindersDialog
          onClose={() => {
            setShowReminders(false)
            reminders.reload()
          }}
        />
      )}

      <div className={cn('flex flex-col gap-1 pt-1 pb-3', labels ? 'px-3' : 'px-2.5')}>
        <button
          type="button"
          onClick={onHelp}
          title={labels ? undefined : `Atajos de teclado (${HELP_KEY})`}
          className={cn(navClass(labels)({ isActive: false }), 'cursor-pointer')}
        >
          <Keyboard className="size-5 shrink-0" aria-hidden />
          <span className={labels ? undefined : 'sr-only'}>Atajos de teclado</span>
          {labels && <Kbd className="ml-auto">{HELP_KEY}</Kbd>}
        </button>
        <NavLink
          to="/settings"
          className={navClass(labels)}
          title={labels ? undefined : 'Configuración'}
        >
          <Settings className="size-5 shrink-0" aria-hidden />
          <span className={labels ? undefined : 'sr-only'}>Configuración</span>
        </NavLink>
      </div>
    </div>
  )

  return (
    // El hueco siempre es del ancho reducido o completo; abierto encima, no empuja la pantalla
    <aside className={cn('relative shrink-0', nav.mode === 'expanded' ? 'w-72' : 'w-[4.75rem]')}>
      {nav.mode === 'overlay' && (
        <button
          type="button"
          aria-label="Cerrar el menú"
          data-nav-overlay
          tabIndex={-1}
          onClick={close}
          className="fixed inset-0 z-30 cursor-default bg-black/10"
        />
      )}
      {panel}
    </aside>
  )
}

/**
 * La PC y su estado, arriba del menú (como la tarjeta de la cuenta en Windows 11): nombre,
 * si es la principal o a cuál está enlazada, y un punto de color si hay conexión. En la otra
 * PC el estado va primero ("Sin conexión con Taller"): si el nombre es largo, se corta el
 * nombre y no el estado.
 */
function PcCard({ labels }: Readonly<{ labels: boolean }>): ReactElement {
  const { info, connection } = useSystem()
  const navigate = useNavigate()
  const ready = connection?.status === 'ready'
  const name = info?.deviceName || 'Esta PC'
  const principal = info?.mode === 'secundaria' ? (info.principal?.name ?? 'la principal') : null
  const state = ready
    ? { dot: 'bg-emerald-600', text: principal ? `Conectada a ${principal}` : 'Conectada' }
    : connection?.status === 'starting'
      ? {
          dot: 'bg-amber-500',
          text: principal ? `Conectando con ${principal}…` : 'Arrancando…'
        }
      : { dot: 'bg-red-600', text: principal ? `Sin conexión con ${principal}` : 'Sin conexión' }
  const line = principal ? state.text : `PC principal · ${state.text}`
  const summary = `${name} · ${line}`

  return (
    <div className={labels ? 'px-3' : 'px-2.5'}>
      <button
        type="button"
        onClick={() => navigate('/settings', { state: { focus: 'pc' } })}
        title={`${summary} · Ver lo de esta PC`}
        aria-label={summary}
        className={cn(
          'flex w-full cursor-pointer items-center gap-3 rounded-lg text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40',
          labels ? 'px-2 py-2' : 'justify-center py-2'
        )}
      >
        <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-black/[0.06]">
          <Monitor className="size-5 text-foreground" aria-hidden />
          <span
            className={cn(
              'absolute right-0 bottom-0 size-3 rounded-full ring-2 ring-background',
              state.dot
            )}
            aria-hidden
          />
        </span>
        {labels && (
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-base font-semibold text-foreground">{name}</span>
            <span className="block truncate text-sm text-muted-foreground">{line}</span>
          </span>
        )}
      </button>
    </div>
  )
}
