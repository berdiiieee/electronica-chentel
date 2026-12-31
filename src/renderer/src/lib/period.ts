/**
 * Periodos para filtrar por fecha (Notas, Estadísticas, Vendidos, Historial y la barra de
 * pendientes). Todo va en la hora de esta PC: los días empiezan a medianoche y la semana, en lunes.
 */

export type PresetPeriod = 'today' | 'week' | 'month' | 'lastMonth' | 'year' | 'all'
export type PeriodUnit = 'day' | 'week' | 'month' | 'year'
/** Uno de la lista, o un día, semana, mes o año elegido en el calendario (`date`: su primer día) */
export type Period =
  | { kind: PresetPeriod }
  | { kind: 'picked'; unit: PeriodUnit; date: string /* 2026-12-14 */ }

export interface PresetOption {
  value: PresetPeriod
  label: string
}

/** Los de Estadísticas */
export const PRESETS: PresetOption[] = [
  { value: 'today', label: 'Hoy' },
  { value: 'week', label: 'Esta semana' },
  { value: 'month', label: 'Este mes' },
  { value: 'lastMonth', label: 'Mes pasado' },
  { value: 'year', label: 'Este año' },
  { value: 'all', label: 'Todo' }
]
/** Los de las listas y la barra de pendientes */
export const SHORT_PRESETS = PRESETS.slice(0, 3)

export interface PeriodRange {
  from: Date | null
  /** No incluida */
  to: Date | null
  /** "Diciembre de 2026, hasta hoy" */
  label: string
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const pad = (n: number): string => String(n).padStart(2, '0')

/** "2026-12-14", en la hora de esta PC */
export const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function fromDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d || 1)
}

export const addDays = (d: Date, n: number): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** El primer día (a medianoche) del día, semana, mes o año en el que cae `d` */
export function startOf(unit: PeriodUnit, d: Date): Date {
  if (unit === 'year') return new Date(d.getFullYear(), 0, 1)
  if (unit === 'month') return new Date(d.getFullYear(), d.getMonth(), 1)
  return addDays(d, unit === 'week' ? -((d.getDay() + 6) % 7) : 0)
}

/** El primer día del que sigue (o del anterior, con -1) */
function shift(unit: PeriodUnit, start: Date, n: number): Date {
  if (unit === 'year') return new Date(start.getFullYear() + n, 0, 1)
  if (unit === 'month') return new Date(start.getFullYear(), start.getMonth() + n, 1)
  return addDays(start, unit === 'week' ? 7 * n : n)
}

const dayMonth = (d: Date): string =>
  d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })
const longDay = (d: Date): string =>
  d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })

/** "Noviembre de 2026" (acepta "2026-11" y "2026-11-01") */
export function monthName(key: string, style: 'long' | 'short' = 'long'): string {
  const d = fromDayKey(key)
  if (style === 'short') return d.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '')
  return cap(d.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }))
}

/** "Semana del 14 al 20 de diciembre"; con el año solo si no es el de hoy o si lo cruza */
export function weekName(monday: Date, now = new Date()): string {
  const sunday = addDays(monday, 6)
  const crosses = monday.getFullYear() !== sunday.getFullYear()
  const first = crosses
    ? `${dayMonth(monday)} de ${monday.getFullYear()}`
    : monday.getMonth() === sunday.getMonth()
      ? String(monday.getDate())
      : dayMonth(monday)
  const year =
    crosses || sunday.getFullYear() !== now.getFullYear() ? ` de ${sunday.getFullYear()}` : ''
  return `Semana del ${first} al ${dayMonth(sunday)}${year}`
}

function pickedName(unit: PeriodUnit, start: Date, now: Date): string {
  if (unit === 'year') return `Año ${start.getFullYear()}`
  if (unit === 'month') return monthName(dayKey(start))
  if (unit === 'week') return weekName(start, now)
  const year = start.getFullYear() === now.getFullYear() ? '' : ` de ${start.getFullYear()}`
  return cap(longDay(start)) + year
}

/** Fechas de cada periodo. */
export function periodRange(p: Period, now = new Date()): PeriodRange {
  const y = now.getFullYear()
  const m = now.getMonth()
  const today = startOf('day', now)
  const tomorrow = addDays(today, 1)
  switch (p.kind) {
    case 'today':
      return { from: today, to: tomorrow, label: `Hoy, ${longDay(today)}` }
    case 'week': {
      const monday = startOf('week', now)
      return {
        from: monday,
        to: tomorrow,
        label:
          monday.getTime() === today.getTime()
            ? `Hoy, lunes ${dayMonth(today)}`
            : `Del lunes ${dayMonth(monday)} a hoy`
      }
    }
    case 'month':
      return {
        from: startOf('month', now),
        to: tomorrow,
        label: `${monthName(dayKey(today))}, hasta hoy`
      }
    case 'lastMonth': {
      const from = new Date(y, m - 1, 1)
      return { from, to: new Date(y, m, 1), label: monthName(dayKey(from)) }
    }
    case 'year':
      return { from: new Date(y, 0, 1), to: tomorrow, label: `${y}, hasta hoy` }
    case 'all':
      return { from: null, to: null, label: 'Desde la primera nota' }
    case 'picked': {
      const from = fromDayKey(p.date)
      return { from, to: shift(p.unit, from, 1), label: pickedName(p.unit, from, now) }
    }
  }
}

/** Cómo se llama el periodo en un botón o en una frase: "Esta semana", "Semana del 14 al…" */
export function periodName(p: Period, now = new Date()): string {
  if (p.kind === 'picked') return periodRange(p, now).label
  return PRESETS.find((o) => o.value === p.kind)?.label ?? ''
}

/** Lo que se eligió en el calendario. El día, la semana, el mes y el año de hoy son los de la lista. */
export function pickPeriod(unit: PeriodUnit, d: Date, now = new Date()): Period {
  const start = startOf(unit, d)
  if (start.getTime() === startOf(unit, now).getTime())
    return { kind: unit === 'day' ? 'today' : unit }
  return { kind: 'picked', unit, date: dayKey(start) }
}

export function unitOf(p: Period): PeriodUnit | null {
  if (p.kind === 'picked') return p.unit
  if (p.kind === 'today') return 'day'
  if (p.kind === 'week' || p.kind === 'year') return p.kind
  return p.kind === 'month' || p.kind === 'lastMonth' ? 'month' : null
}

/** El anterior (-1) o el siguiente (1) del mismo tamaño; null si no hay (Todo o el futuro) */
export function stepPeriod(p: Period, dir: -1 | 1, now = new Date()): Period | null {
  const unit = unitOf(p)
  const from = periodRange(p, now).from
  if (!unit || !from) return null
  const next = shift(unit, from, dir)
  return next > now ? null : pickPeriod(unit, next, now)
}

/** `from` y `to` para la liga del servidor */
export function rangeParams(r: Pick<PeriodRange, 'from' | 'to'>): Record<string, string> {
  return {
    ...(r.from && { from: r.from.toISOString() }),
    ...(r.to && { to: r.to.toISOString() })
  }
}

export function inPeriod(date: string | Date, r: Pick<PeriodRange, 'from' | 'to'>): boolean {
  const d = new Date(date)
  return (!r.from || d >= r.from) && (!r.to || d < r.to)
}

/** Los meses ("2026-11") que caen dentro del periodo, para resaltarlos en la gráfica. */
export function monthsInRange(months: string[], r: PeriodRange): Set<string> {
  return new Set(
    months.filter((key) => {
      const start = fromDayKey(key)
      const end = shift('month', start, 1)
      return (!r.from || end > r.from) && (!r.to || start < r.to)
    })
  )
}
