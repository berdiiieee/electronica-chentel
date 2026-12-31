import { useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Popover } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import {
  addDays,
  dayKey,
  monthName,
  periodName,
  periodRange,
  pickPeriod,
  startOf,
  stepPeriod,
  unitOf,
  weekName,
  type Period,
  type PeriodUnit,
  type PresetOption,
  type PresetPeriod
} from '@/lib/period'
import { cn } from '@/lib/utils'

const UNITS: { value: PeriodUnit; label: string }[] = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
  { value: 'year', label: 'Año' }
]
/** Cuántos años se ven a la vez */
const YEARS = 12
const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do']

const CELL =
  'flex h-10 items-center justify-center rounded-lg text-base transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40'
/** Lo que todavía no llega se ve, pero no se puede elegir */
const CELL_STATE = (chosen: boolean, off: boolean): string =>
  chosen
    ? 'bg-primary font-semibold text-primary-foreground'
    : off
      ? 'cursor-not-allowed text-muted-foreground/50'
      : 'cursor-pointer hover:bg-accent'

/** Las flechas del teclado pasan de un cuadro a otro; las orillas se saltan lo que no se puede */
function moveWithArrows(e: KeyboardEvent<HTMLDivElement>, columns: number): void {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key]
  if (!step) return
  const cells = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
  const at = cells.indexOf(document.activeElement as HTMLButtonElement)
  if (at < 0) return
  e.preventDefault()
  cells[at + step]?.focus()
}

/**
 * Calendario para elegir un día, una semana (lunes a domingo), un mes o un año. Empieza en lo que ya está
 * elegido y no deja escoger fechas que todavía no llegan.
 */
function Calendar({
  value,
  onPick
}: Readonly<{ value: Period | null; onPick: (p: Period) => void }>): ReactElement {
  const now = new Date()
  const from = value && periodRange(value, now).from
  const chosenUnit = value && unitOf(value)
  const [unit, setUnit] = useState<PeriodUnit>(chosenUnit ?? 'week')
  /** El mes que se está viendo (en "Mes", el año; en "Año", la lista de 12 en la que está) */
  const [view, setView] = useState(() => startOf('month', from ?? now))
  const byMonth = unit === 'month'
  const byYear = unit === 'year'
  const isChosen = (d: Date): boolean => chosenUnit === unit && from?.getTime() === d.getTime()

  const move = (n: number): void =>
    setView((v) => {
      const next =
        byMonth || byYear
          ? new Date(v.getFullYear() + n * (byYear ? YEARS : 1), v.getMonth())
          : new Date(v.getFullYear(), v.getMonth() + n)
      return next > now ? startOf('month', now) : next
    })
  // De 12 en 12 contando desde este año: el de hoy siempre sale en la primera lista
  const lastYear =
    now.getFullYear() - Math.floor((now.getFullYear() - view.getFullYear()) / YEARS) * YEARS
  const lastView = byYear
    ? lastYear >= now.getFullYear()
    : byMonth
      ? view.getFullYear() >= now.getFullYear()
      : view.getTime() >= startOf('month', now).getTime()

  const first = startOf('week', view)
  const weeks = Array.from({ length: 6 }, (_, i) => addDays(first, i * 7)).filter(
    (monday) =>
      monday.getMonth() === view.getMonth() || addDays(monday, 6).getMonth() === view.getMonth()
  )

  return (
    <div className="flex flex-col gap-2">
      <ChoiceChips
        label="Qué elegir"
        options={UNITS}
        value={unit}
        onChange={(v) => setUnit(v as PeriodUnit)}
      />
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="icon"
          aria-label={byYear ? 'Años anteriores' : byMonth ? 'Año anterior' : 'Mes anterior'}
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span className="text-base font-semibold" aria-live="polite">
          {byYear
            ? `${lastYear - YEARS + 1} a ${lastYear}`
            : byMonth
              ? view.getFullYear()
              : monthName(dayKey(view))}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={byYear ? 'Años siguientes' : byMonth ? 'Año siguiente' : 'Mes siguiente'}
          disabled={lastView}
          onClick={() => move(1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>

      {byYear ? (
        <div className="grid grid-cols-3 gap-1" onKeyDown={(e) => moveWithArrows(e, 3)}>
          {Array.from({ length: YEARS }, (_, i) => new Date(lastYear - YEARS + 1 + i, 0, 1)).map(
            (d) => (
              <button
                key={d.getFullYear()}
                type="button"
                disabled={d > now}
                aria-pressed={isChosen(d)}
                onClick={() => onPick(pickPeriod('year', d, now))}
                className={cn(CELL, CELL_STATE(isChosen(d), d > now))}
              >
                {d.getFullYear()}
              </button>
            )
          )}
        </div>
      ) : byMonth ? (
        <div className="grid grid-cols-3 gap-1" onKeyDown={(e) => moveWithArrows(e, 3)}>
          {Array.from({ length: 12 }, (_, i) => new Date(view.getFullYear(), i, 1)).map((d) => (
            <button
              key={d.getMonth()}
              type="button"
              disabled={d > now}
              aria-pressed={isChosen(d)}
              aria-label={monthName(dayKey(d))}
              onClick={() => onPick(pickPeriod('month', d, now))}
              className={cn(CELL, 'capitalize', CELL_STATE(isChosen(d), d > now))}
            >
              {monthName(dayKey(d), 'short')}
            </button>
          ))}
        </div>
      ) : (
        <div onKeyDown={(e) => moveWithArrows(e, unit === 'week' ? 1 : 7)}>
          <div className="grid grid-cols-7 text-center text-sm text-muted-foreground" aria-hidden>
            {WEEKDAYS.map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>
          {weeks.map((monday) => {
            const days = WEEKDAYS.map((_, i) => addDays(monday, i))
            const other = (d: Date): boolean => d.getMonth() !== view.getMonth()
            const isToday = (d: Date): boolean => dayKey(d) === dayKey(now)
            if (unit === 'week')
              return (
                <button
                  key={dayKey(monday)}
                  type="button"
                  disabled={monday > now}
                  aria-pressed={isChosen(monday)}
                  aria-label={weekName(monday, now)}
                  onClick={() => onPick(pickPeriod('week', monday, now))}
                  className={cn(
                    CELL,
                    'grid w-full grid-cols-7',
                    CELL_STATE(isChosen(monday), monday > now)
                  )}
                >
                  {days.map((d) => (
                    <span
                      key={d.getDate()}
                      className={cn(
                        (other(d) || d > now) && 'opacity-50',
                        isToday(d) && 'font-bold underline underline-offset-4'
                      )}
                    >
                      {d.getDate()}
                    </span>
                  ))}
                </button>
              )
            return (
              <div key={dayKey(monday)} className="grid grid-cols-7">
                {days.map((d) => (
                  <button
                    key={d.getDate()}
                    type="button"
                    disabled={d > now}
                    aria-pressed={isChosen(d)}
                    aria-label={periodRange({ kind: 'picked', unit: 'day', date: dayKey(d) }).label}
                    onClick={() => onPick(pickPeriod('day', d, now))}
                    className={cn(
                      CELL,
                      CELL_STATE(isChosen(d), d > now),
                      other(d) && d <= now && !isChosen(d) && 'text-muted-foreground',
                      isToday(d) && 'font-bold underline underline-offset-4'
                    )}
                  >
                    {d.getDate()}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/**
 * Botón que abre el calendario. Con `presets`, arriba van también "Hoy", "Esta semana" y "Este
 * mes" para elegirlos de un clic.
 */
export function DateButton({
  value,
  onChange,
  presets,
  children = 'Elegir fecha',
  label,
  active,
  className
}: Readonly<{
  value: Period | null
  onChange: (p: Period) => void
  presets?: PresetOption[]
  children?: ReactNode
  /** Para el lector de pantalla: "Fecha de las notas: Esta semana" */
  label?: string
  /** Hay una fecha elegida con este botón */
  active?: boolean
  className?: string
}>): ReactElement {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  /** Abajo del botón; si ahí no cabe entero (letra muy grande), a un lado */
  const [side, setSide] = useState<'bottom' | 'left'>('bottom')
  const toggle = (next: boolean): void => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const below = window.innerHeight - (button.current?.getBoundingClientRect().bottom ?? 0)
    setSide(below < 28 * rem ? 'left' : 'bottom')
    setOpen(next)
  }
  const pick = (p: Period): void => {
    setOpen(false)
    onChange(p)
  }
  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        <Button
          ref={button}
          variant="outline"
          aria-label={label}
          className={cn(active && 'border-primary bg-primary-soft', className)}
        >
          <CalendarDays aria-hidden />
          {children}
          <ChevronDown className="text-muted-foreground" aria-hidden />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          align={side === 'left' ? 'start' : 'end'}
          sideOffset={6}
          collisionPadding={12}
          aria-label="Elegir fecha"
          className="z-50 flex max-h-(--radix-popover-content-available-height) w-[24.5rem] flex-col gap-3 overflow-y-auto rounded-xl border border-black/10 bg-popover p-3 text-popover-foreground shadow-lg outline-none"
        >
          {presets && (
            <div className="border-b border-border pb-3">
              <ChoiceChips
                label="Periodo"
                options={presets}
                value={value?.kind ?? null}
                onChange={(v) => pick({ kind: v as PresetPeriod })}
              />
            </div>
          )}
          <Calendar value={value} onPick={pick} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** "‹ Semana del 14 al 20 de diciembre ›": para ir de una en una sin abrir el calendario */
export function PeriodSteps({
  value,
  onChange,
  children
}: Readonly<{
  value: Period
  onChange: (p: Period) => void
  children: ReactNode
}>): ReactElement {
  const unit = unitOf(value)
  if (!unit) return <>{children}</>
  const before = stepPeriod(value, -1)
  const after = stepPeriod(value, 1)
  const [prev, next] = {
    day: ['Día anterior', 'Día siguiente'],
    week: ['Semana anterior', 'Semana siguiente'],
    month: ['Mes anterior', 'Mes siguiente'],
    year: ['Año anterior', 'Año siguiente']
  }[unit]
  return (
    <span className="inline-flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        title={prev}
        aria-label={prev}
        onClick={() => before && onChange(before)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      {children}
      <Button
        variant="ghost"
        size="icon-sm"
        title={next}
        aria-label={next}
        disabled={!after}
        onClick={() => after && onChange(after)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </span>
  )
}

/**
 * El filtro de fecha que está puesto en una lista, con flechas y "Quitar". Va arriba de la tabla
 * para que nadie crea que faltan notas.
 */
export function PeriodFilterLine({
  value,
  onChange,
  onClear,
  what
}: Readonly<{
  value: Period | null
  onChange: (p: Period) => void
  onClear: () => void
  /** Qué más se está filtrando: "Por reparar" */
  what?: string
}>): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base" role="status">
      {what && <span className="font-semibold">{what}</span>}
      {value && (
        <PeriodSteps value={value} onChange={onChange}>
          <span className="font-semibold">{periodName(value)}</span>
        </PeriodSteps>
      )}
      <Button variant="outline" size="sm" onClick={onClear}>
        <X aria-hidden /> Quitar
      </Button>
    </div>
  )
}
