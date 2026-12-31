/** Estadísticas: lo que manda GET /api/stats (los periodos están en lib/period.ts). */

export interface StatsGroup {
  name: string
  count: number
  amount: number
}

export interface StatsMonth {
  /** "2026-12" */
  month: string
  repairs: number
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
    toNotify: number
    notPicked: number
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
  months: StatsMonth[]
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
