/** Estadísticas: lo que manda GET /api/stats y los periodos para elegir. */

export interface StatsGroup {
  name: string
  count: number
  amount: number
}

export interface StatsMonth {
  /** "2026-12" */
  month: string
  repairs: number
  products: number
  spent: number
}

export interface Stats {
  range: { from: string | null; to: string | null }
  repairs: {
    received: number
    cancelled: number
    delivered: number
    returnedUnrepaired: number
    /** Lo cobrado al entregar más los anticipos dejados en el periodo */
    collected: number
    /** De lo cobrado, cuánto fue de anticipos */
    deposits: number
    /** No los recogieron: se quedaron en el taller */
    abandoned: number
    withoutCost: number
    averageTicket: number | null
    partsCost: number
    daysToReady: number | null
    daysToPickup: number | null
    unrepairable: number
    /** El cliente no quiso la reparación */
    declined: number
    warrantyReturns: number
    warrantyPartsCost: number
    byTechnician: StatsGroup[]
    byDeviceType: StatsGroup[]
  }
  /** De lo que entró en el periodo, lo que sigue en el taller */
  shop: {
    received: number
    open: number
    inRepair: number
    waiting: number
    waitingValue: number
    waitingWithoutPrice: number
    old: number
    oldValue: number
  }
  products: {
    unitsSold: number
    revenue: number
    costOfSold: number
    profit: number
    belowCost: number
    invested: number
    sentToParts: number
    sentToPartsCost: number
    top: Array<{ id: string; description: string; units: number; revenue: number; profit: number }>
    stockUnits: number
    stockCost: number
    stockExpected: number
    stockWithoutPrice: number
  }
  parts: {
    boughtPieces: number
    boughtCost: number
    boughtWithoutPrice: number
    usedPieces: number
    usedCost: number
    usedLinkedPieces: number
    stockPieces: number
    stockCost: number
  }
  totals: { in: number; out: number; net: number }
  months: StatsMonth[]
}

export type PresetPeriod = 'today' | 'week' | 'month' | 'lastMonth' | 'year' | 'all'
/** Un periodo de la lista, o un mes que se eligió en la gráfica ("2026-11") */
export type Period = { kind: PresetPeriod } | { kind: 'pickedMonth'; month: string }

export const PRESETS: { value: PresetPeriod; label: string }[] = [
  { value: 'today', label: 'Hoy' },
  { value: 'week', label: 'Esta semana' },
  { value: 'month', label: 'Este mes' },
  { value: 'lastMonth', label: 'Mes pasado' },
  { value: 'year', label: 'Este año' },
  { value: 'all', label: 'Todo' }
]

export interface PeriodRange {
  from: Date | null
  /** No incluida */
  to: Date | null
  /** "Diciembre de 2026, hasta hoy" */
  label: string
}

const longDay = (d: Date): string =>
  d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
const dayMonth = (d: Date): string =>
  d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })

/** "Noviembre de 2026" */
export function monthName(key: string, style: 'long' | 'short' = 'long'): string {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1, 1)
  if (style === 'short') return d.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '')
  const text = d.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** Fechas de cada periodo, en la hora de esta PC (los días empiezan a medianoche). */
export function periodRange(p: Period, now = new Date()): PeriodRange {
  const y = now.getFullYear()
  const m = now.getMonth()
  const today = new Date(y, m, now.getDate())
  const tomorrow = new Date(y, m, now.getDate() + 1)
  switch (p.kind) {
    case 'today':
      return { from: today, to: tomorrow, label: `Hoy, ${longDay(today)}` }
    case 'week': {
      // La semana empieza el lunes
      const back = (today.getDay() + 6) % 7
      const monday = new Date(y, m, now.getDate() - back)
      return {
        from: monday,
        to: tomorrow,
        label: back === 0 ? `Hoy, lunes ${dayMonth(today)}` : `Del lunes ${dayMonth(monday)} a hoy`
      }
    }
    case 'month':
      return {
        from: new Date(y, m, 1),
        to: tomorrow,
        label: `${monthName(`${y}-${m + 1}`)}, hasta hoy`
      }
    case 'lastMonth': {
      const from = new Date(y, m - 1, 1)
      return {
        from,
        to: new Date(y, m, 1),
        label: monthName(`${from.getFullYear()}-${from.getMonth() + 1}`)
      }
    }
    case 'year':
      return { from: new Date(y, 0, 1), to: tomorrow, label: `${y}, hasta hoy` }
    case 'all':
      return { from: null, to: null, label: 'Desde la primera nota' }
    case 'pickedMonth': {
      const [py, pm] = p.month.split('-').map(Number)
      return {
        from: new Date(py, pm - 1, 1),
        to: new Date(py, pm, 1),
        label: cap(monthName(p.month))
      }
    }
  }
}

/** Los meses ("2026-11") que caen dentro del periodo, para resaltarlos en la gráfica. */
export function monthsInRange(months: string[], r: PeriodRange): Set<string> {
  return new Set(
    months.filter((key) => {
      const [y, m] = key.split('-').map(Number)
      const start = new Date(y, m - 1, 1)
      const end = new Date(y, m, 1)
      return (!r.from || end > r.from) && (!r.to || start < r.to)
    })
  )
}

/** "$12,345" (sin centavos: en las cuentas grandes estorban) */
export function money0(n: number): string {
  return n.toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
    minimumFractionDigits: 0
  })
}

/** "+$350" / "−$120" */
export function signedMoney0(n: number): string {
  if (Math.round(n) === 0) return money0(0)
  return `${n > 0 ? '+' : '−'}${money0(Math.abs(n))}`
}

export const plural = (n: number, one: string, many: string): string =>
  `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`

/** "3 días", "medio día", "menos de un día" */
export function daysText(d: number | null): string {
  if (d === null) return '—'
  if (d < 0.5) return 'el mismo día'
  if (d < 1.5) return '1 día'
  return `${Math.round(d)} días`
}
