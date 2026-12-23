import { useId, useState, type ReactElement, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, ExternalLink, Loader2, type LucideIcon } from 'lucide-react'
import { LoadError } from '@/components/common/LoadError'
import { cn } from '@/lib/utils'

/**
 * Piezas de Configuración, como en Windows 11: cada opción es un renglón con su ícono,
 * nombre, una explicación corta y el control a la derecha. Si no cabe, el control baja
 * al siguiente renglón. `id` sirve para que el buscador lleve directo a la opción.
 */
const PANEL = 'rounded-lg border border-border bg-card'
const LINE = 'flex min-h-16 flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3'

/** Renglones juntos, con un título chico opcional arriba. */
export function SettingsGroup({
  title,
  description,
  children
}: Readonly<{ title?: string; description?: ReactNode; children: ReactNode }>): ReactElement {
  return (
    <section className="flex flex-col gap-1">
      {(title || description) && (
        <header className="mb-1.5">
          {title && <h2 className="text-base font-semibold text-foreground">{title}</h2>}
          {description && <p className="text-base text-muted-foreground">{description}</p>}
        </header>
      )}
      {children}
    </section>
  )
}

function RowText({
  icon: Icon,
  title,
  description,
  htmlFor,
  muted
}: Readonly<{
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  htmlFor?: string
  muted?: boolean
}>): ReactElement {
  const titleClass = cn(
    'block text-base font-medium break-words',
    muted ? 'text-muted-foreground' : 'text-foreground'
  )
  return (
    <>
      {Icon && <Icon className="size-5 shrink-0 text-foreground" strokeWidth={1.75} aria-hidden />}
      <span className="min-w-[13rem] flex-1">
        {htmlFor ? (
          <label htmlFor={htmlFor} className={titleClass}>
            {title}
          </label>
        ) : (
          <span className={titleClass}>{title}</span>
        )}
        {description && (
          <span className="block text-sm break-words text-muted-foreground">{description}</span>
        )}
      </span>
    </>
  )
}

export function SettingsRow({
  id,
  icon,
  title,
  description,
  htmlFor,
  muted,
  children
}: Readonly<{
  id?: string
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  /** Campo de la derecha: el nombre del renglón es su etiqueta */
  htmlFor?: string
  muted?: boolean
  /** El control de la derecha */
  children?: ReactNode
}>): ReactElement {
  return (
    <div id={id} className={cn(PANEL, LINE)}>
      <RowText {...{ icon, title, description, htmlFor, muted }} />
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

/** Renglón que se puede tocar completo: abre algo aquí (›) o en el navegador (↗). */
export function SettingsLinkRow({
  id,
  icon,
  title,
  description,
  href,
  onClick
}: Readonly<{
  id?: string
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  href?: string
  onClick?: () => void
}>): ReactElement {
  const className = cn(
    PANEL,
    LINE,
    'w-full cursor-pointer text-left transition-colors outline-none hover:bg-[#f9f9f9] focus-visible:ring-[3px] focus-visible:ring-ring/40'
  )
  const text = <RowText {...{ icon, title, description }} />
  if (href)
    return (
      <a id={id} href={href} target="_blank" rel="noreferrer" className={className}>
        {text}
        <ExternalLink className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      </a>
    )
  return (
    <button id={id} type="button" onClick={onClick} className={className}>
      {text}
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  )
}

/** Renglón que se abre hacia abajo para lo que ocupa más espacio (textos, acomodos). */
export function SettingsExpander({
  id,
  icon,
  title,
  description,
  defaultOpen = false,
  children
}: Readonly<{
  id?: string
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}>): ReactElement {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  return (
    <div id={id} className={PANEL}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          LINE,
          'w-full cursor-pointer rounded-lg text-left transition-colors outline-none hover:bg-[#f9f9f9] focus-visible:ring-[3px] focus-visible:ring-ring/40'
        )}
      >
        <RowText {...{ icon, title, description }} />
        <ChevronDown
          className={cn(
            'size-5 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180'
          )}
          aria-hidden
        />
      </button>
      {open && (
        <div id={panelId} className="border-t border-border px-4 py-5">
          {children}
        </div>
      )}
    </div>
  )
}

const HERO_TONES = {
  success: 'bg-[#dff6dd] text-[#0f7b0f]',
  warning: 'bg-[#fff4ce] text-[#9d5d00]',
  neutral: 'bg-black/[0.05] text-foreground'
} as const

/**
 * El estado, en grande arriba de la sección (como Windows Update): qué pasa, desde cuándo
 * y el botón principal. Con `progress` sale la barra de avance.
 */
export function SettingsStatus({
  id,
  icon: Icon,
  tone = 'neutral',
  spin = false,
  title,
  description,
  progress,
  children
}: Readonly<{
  id?: string
  icon: LucideIcon
  tone?: keyof typeof HERO_TONES
  spin?: boolean
  title: ReactNode
  description?: ReactNode
  /** De 0 a 100 */
  progress?: number
  children?: ReactNode
}>): ReactElement {
  return (
    <div id={id} className={cn(PANEL, 'flex flex-col gap-4 px-5 py-5')}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <span
          className={cn(
            'flex size-14 shrink-0 items-center justify-center rounded-full',
            HERO_TONES[tone]
          )}
          aria-hidden
        >
          <Icon className={cn('size-7', spin && 'animate-spin')} />
        </span>
        <div className="min-w-[15rem] flex-1" aria-live="polite">
          <p className="font-display text-xl font-semibold text-foreground">{title}</p>
          {description && <p className="text-base text-muted-foreground">{description}</p>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
      {progress !== undefined && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1 overflow-hidden rounded-full bg-black/10"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </div>
  )
}

export function SettingsLoading({
  text = 'Cargando…',
  error,
  onRetry
}: Readonly<{ text?: string; error?: string; onRetry?: () => void }>): ReactElement {
  if (error && onRetry) return <LoadError error={error} onRetry={onRetry} />
  return (
    <p className="flex items-center gap-2 py-6 text-base text-muted-foreground" role="status">
      <Loader2 className="size-5 animate-spin" aria-hidden /> {text}
    </p>
  )
}
