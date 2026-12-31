/**
 * Las cuentas del negocio (pantalla Estadísticas), sin base de datos para poder probarlas.
 *
 * Solo usa lo que el programa sí guarda:
 * - Reparaciones: lo cobrado es el costo final de cada aparato el día que se entregó,
 *   menos el anticipo (ese entra el día que lo dejaron).
 * - Productos: lo que se vendió (cada venta con su precio) y lo que costó cada unidad
 *   (compra + refacciones repartidas entre las unidades del lote).
 * - Partes: lo que se compró (fecha en que se dio de alta) y lo que se usó ("Usé…").
 * No hay renta, sueldos ni luz: "Entró menos salió" no es la ganancia del negocio.
 */
import { isItemClosed, isItemWaitingPickup, oldInShopCutoff } from './note-status'

export interface StatsItem {
  status: string
  /** Sin arreglo porque el cliente no quiso la reparación */
  declined?: boolean
  deviceType: string | null
  technician: string | null
  finalCost: number | null
  estimatedCost: number | null
  /** Fecha de la nota (cuándo se recibió) */
  receivedAt: Date
  readyAt: Date | null
  deliveredAt: Date | null
  /** Se quedó en el taller porque no lo recogieron */
  abandonedAt: Date | null
  /** Reingreso por garantía */
  warranty: boolean
  /** Piezas que se usaron en este aparato */
  uses: Array<{ quantity: number; unitCost: number | null }>
}

export interface StatsProduct {
  id: string
  description: string
  purchasePrice: number
  originalQuantity: number
  quantity: number
  partsCost: number
  expectedPrice: number | null
  status: string
  createdAt: Date
  sales: Array<{ quantity: number; unitPrice: number; soldAt: Date }>
}

export interface StatsPart {
  origin: string
  purchasePrice: number | null
  /** Las que quedan */
  quantity: number
  /** Las que ya se usaron (de los "Usé…" guardados) */
  used: number
  createdAt: Date
}

export interface StatsUse {
  quantity: number
  unitCost: number | null
  createdAt: Date
  /** Se dijo en qué equipo se usó */
  linked: boolean
}

/** Anticipo de una nota */
export interface StatsDeposit {
  amount: number
  /** Cuándo lo dejó */
  at: Date
  /** Cuándo se descontó al entregar (null = todavía no) */
  usedAt: Date | null
  /** Cuándo se recibió la nota (los cuadros de "en el taller" van por esta fecha) */
  receivedAt: Date
  /** La nota tiene aparatos listos esperando (para restarlo de lo "por cobrar") */
  waiting: boolean
}

export interface StatsInput {
  deposits: StatsDeposit[]
  items: StatsItem[]
  products: StatsProduct[]
  parts: StatsPart[]
  uses: StatsUse[]
}

export interface Range {
  /** Incluida; null = desde siempre */
  from: Date | null
  /** No incluida; null = hasta hoy */
  to: Date | null
}

export interface Group {
  name: string
  count: number
  amount: number
}

export interface MonthRow {
  /** "2026-12" */
  month: string
  repairs: number
  products: number
  /** Compras de productos y partes */
  spent: number
}

export interface Stats {
  range: { from: string | null; to: string | null }
  repairs: {
    received: number
    cancelled: number
    /** Aparatos arreglados que se entregaron */
    delivered: number
    /** Aparatos sin arreglo que se le regresaron al cliente */
    returnedUnrepaired: number
    /** Dinero que entró por reparaciones: lo cobrado al entregar más los anticipos */
    collected: number
    /** De lo que entró, cuánto fue de anticipos dejados en el periodo */
    deposits: number
    /** Aparatos que no recogieron y se quedaron en el taller */
    abandoned: number
    /** Entregados arreglados sin costo final: no entran en lo cobrado */
    withoutCost: number
    /** Lo cobrado entre los entregados que sí tienen costo */
    averageTicket: number | null
    /** Piezas que se usaron en lo entregado */
    partsCost: number
    /** Días típicos (la mediana) desde que se recibe hasta que queda listo */
    daysToReady: number | null
    /** Días típicos desde que queda listo hasta que lo recogen */
    daysToPickup: number | null
    unrepairable: number
    /** El cliente no quiso la reparación (no cuentan como sin arreglo) */
    declined: number
    warrantyReturns: number
    warrantyPartsCost: number
    byTechnician: Group[]
    byDeviceType: Group[]
  }
  /**
   * Lo que sigue en el taller de lo que ENTRÓ en el periodo (por la fecha de la nota).
   * Va por periodo porque las notas viejas del programa anterior nunca se cerraron:
   * contadas todas juntas, no dejaban ver lo que de verdad falta.
   */
  shop: {
    /** Entraron en el periodo (sin los cancelados) */
    received: number
    /** De esos, siguen sin entregar (en reparación o esperando al cliente) */
    open: number
    inRepair: number
    waiting: number
    /** Lo que se cobraría al entregar lo que está listo (costo final o el de revisión) */
    waitingValue: number
    waitingWithoutPrice: number
    old: number
    oldValue: number
  }
  products: {
    unitsSold: number
    revenue: number
    /** Lo que costaron las unidades vendidas */
    costOfSold: number
    profit: number
    belowCost: number
    /** Productos que se compraron en el periodo (con sus refacciones) */
    invested: number
    sentToParts: number
    sentToPartsCost: number
    top: Array<{ id: string; description: string; units: number; revenue: number; profit: number }>
    stockUnits: number
    stockCost: number
    /** Lo que se espera sacar de lo que queda (solo los que tienen precio esperado) */
    stockExpected: number
    stockWithoutPrice: number
  }
  parts: {
    boughtPieces: number
    boughtCost: number
    boughtWithoutPrice: number
    usedPieces: number
    usedCost: number
    /** De lo usado, lo que se dijo en qué equipo */
    usedLinkedPieces: number
    stockPieces: number
    stockCost: number
  }
  totals: {
    in: number
    out: number
    net: number
  }
  /** Los últimos 12 meses (no dependen del periodo elegido) */
  months: MonthRow[]
}

const DAY_MS = 24 * 60 * 60 * 1000
const MONTHS = 12
const GROUPS = 8

const round = (n: number): number => Math.round(n * 100) / 100

function inRange(d: Date | null, r: Range): boolean {
  if (!d) return false
  if (r.from && d < r.from) return false
  if (r.to && d >= r.to) return false
  return true
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const m = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Math.round(m * 10) / 10
}

const days = (from: Date, to: Date): number => Math.max(0, (to.getTime() - from.getTime()) / DAY_MS)

const usesCost = (uses: StatsItem['uses']): number =>
  uses.reduce((sum, u) => sum + u.quantity * (u.unitCost ?? 0), 0)

/** Costo de cada unidad: la compra más las refacciones repartidas en el lote. */
export function unitCost(
  p: Pick<StatsProduct, 'purchasePrice' | 'partsCost' | 'originalQuantity'>
): number {
  return p.purchasePrice + p.partsCost / Math.max(1, p.originalQuantity)
}

/** Los más grandes primero; a partir del octavo se juntan en "Otros". */
function topGroups(map: Map<string, Group>): Group[] {
  const all = [...map.values()].sort((a, b) => b.amount - a.amount || b.count - a.count)
  if (all.length <= GROUPS) return all.map((g) => ({ ...g, amount: round(g.amount) }))
  const head = all.slice(0, GROUPS - 1)
  const rest = all.slice(GROUPS - 1)
  head.push({
    name: 'Otros',
    count: rest.reduce((s, g) => s + g.count, 0),
    amount: rest.reduce((s, g) => s + g.amount, 0)
  })
  return head.map((g) => ({ ...g, amount: round(g.amount) }))
}

function add(map: Map<string, Group>, name: string, count: number, amount: number): void {
  const g = map.get(name) ?? { name, count: 0, amount: 0 }
  g.count += count
  g.amount += amount
  map.set(name, g)
}

const monthKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

/** Los 12 meses que terminan en el mes de `end`. */
function monthKeys(end: Date): string[] {
  const keys: string[] = []
  for (let i = MONTHS - 1; i >= 0; i--) {
    keys.push(monthKey(new Date(end.getFullYear(), end.getMonth() - i, 1)))
  }
  return keys
}

export function computeStats(input: StatsInput, range: Range, now: Date = new Date()): Stats {
  const r = range
  const cutoff = oldInShopCutoff(now)

  /* ---------------- Reparaciones ---------------- */
  let received = 0
  let cancelled = 0
  let delivered = 0
  let returnedUnrepaired = 0
  let collected = 0
  let withoutCost = 0
  let withCostCount = 0
  let partsCost = 0
  let unrepairable = 0
  let declined = 0
  let abandoned = 0
  let warrantyReturns = 0
  let warrantyPartsCost = 0
  const toReady: number[] = []
  const toPickup: number[] = []
  const byTech = new Map<string, Group>()
  const byType = new Map<string, Group>()

  let shopReceived = 0
  let open = 0
  let inRepair = 0
  let waiting = 0
  let waitingValue = 0
  let waitingWithoutPrice = 0
  let old = 0
  let oldValue = 0

  for (const item of input.items) {
    const type = item.deviceType?.trim() || 'Sin tipo'
    if (inRange(item.receivedAt, r)) {
      received += 1
      if (item.status === 'cancelled') cancelled += 1
      if (item.warranty) {
        warrantyReturns += 1
        warrantyPartsCost += usesCost(item.uses)
      }
    }
    if (item.status === 'abandoned' && inRange(item.abandonedAt, r)) abandoned += 1
    if (item.status !== 'cancelled' && inRange(item.readyAt, r)) {
      toReady.push(days(item.receivedAt, item.readyAt as Date))
      if (item.status === 'unrepairable') {
        if (item.declined) declined += 1
        else unrepairable += 1
      }
    }
    if (item.deliveredAt && inRange(item.deliveredAt, r) && item.status !== 'cancelled') {
      const cost = item.finalCost ?? 0
      collected += cost
      if (item.status === 'delivered') {
        delivered += 1
        // Una garantía no se cobra: no cuenta como "sin costo"
        if (item.finalCost !== null) withCostCount += 1
        else if (!item.warranty) withoutCost += 1
        partsCost += usesCost(item.uses)
        add(byTech, item.technician?.trim() || 'Sin técnico', 1, cost)
        add(byType, type, 1, cost)
      } else {
        returnedUnrepaired += 1
        if (cost > 0) add(byType, type, 0, cost)
      }
      if (item.readyAt) toPickup.push(days(item.readyAt, item.deliveredAt))
    }

    // Lo que sigue en el taller de lo que entró en el periodo
    if (inRange(item.receivedAt, r) && item.status !== 'cancelled') shopReceived += 1
    if (inRange(item.receivedAt, r) && !isItemClosed(item)) {
      open += 1
      const value = item.finalCost ?? item.estimatedCost
      if (item.status === 'pending') inRepair += 1
      if (isItemWaitingPickup(item)) {
        waiting += 1
        if (value === null) waitingWithoutPrice += 1
        else waitingValue += value
      }
      if (item.receivedAt < cutoff) {
        old += 1
        oldValue += value ?? 0
      }
    }
  }
  const deliveredCollected = [...byTech.values()].reduce((s, g) => s + g.amount, 0)

  // Anticipos: entran el día que los dejan y se restan de lo cobrado en la entrega
  let depositsIn = 0
  for (const d of input.deposits) {
    if (inRange(d.at, r)) depositsIn += d.amount
    if (d.usedAt && inRange(d.usedAt, r)) collected -= d.amount
    if (!d.usedAt && d.waiting && inRange(d.receivedAt, r)) waitingValue -= d.amount
  }
  collected += depositsIn
  waitingValue = Math.max(0, waitingValue)

  /* ---------------- Productos ---------------- */
  let unitsSold = 0
  let revenue = 0
  let costOfSold = 0
  let belowCost = 0
  let invested = 0
  let stockUnits = 0
  let stockCost = 0
  let stockExpected = 0
  let stockWithoutPrice = 0
  const top: Stats['products']['top'] = []

  for (const p of input.products) {
    const each = unitCost(p)
    if (inRange(p.createdAt, r)) invested += p.purchasePrice * p.originalQuantity + p.partsCost
    let units = 0
    let money = 0
    for (const s of p.sales) {
      if (!inRange(s.soldAt, r)) continue
      units += s.quantity
      money += s.quantity * s.unitPrice
      if (s.unitPrice < each) belowCost += 1
    }
    if (units > 0) {
      unitsSold += units
      revenue += money
      costOfSold += units * each
      top.push({
        id: p.id,
        description: p.description,
        units,
        revenue: round(money),
        profit: round(money - units * each)
      })
    }
    if (p.quantity > 0 && (p.status === 'in_progress' || p.status === 'for_sale')) {
      stockUnits += p.quantity
      stockCost += p.quantity * each
      if (p.expectedPrice === null) stockWithoutPrice += p.quantity
      else stockExpected += p.quantity * p.expectedPrice
    }
  }
  top.sort((a, b) => b.profit - a.profit)

  /* ---------------- Partes ---------------- */
  let boughtPieces = 0
  let boughtCost = 0
  let boughtWithoutPrice = 0
  let sentToParts = 0
  let sentToPartsCost = 0
  let stockPieces = 0
  let partsStockCost = 0
  for (const part of input.parts) {
    if (part.quantity > 0) {
      stockPieces += part.quantity
      partsStockCost += part.quantity * (part.purchasePrice ?? 0)
    }
    if (!inRange(part.createdAt, r)) continue
    if (part.origin === 'from_product') {
      sentToParts += 1
      sentToPartsCost += part.purchasePrice ?? 0
      continue
    }
    const pieces = part.quantity + part.used
    boughtPieces += pieces
    if (part.purchasePrice === null) boughtWithoutPrice += 1
    else boughtCost += pieces * part.purchasePrice
  }

  let usedPieces = 0
  let usedCost = 0
  let usedLinkedPieces = 0
  for (const u of input.uses) {
    if (!inRange(u.createdAt, r)) continue
    usedPieces += u.quantity
    usedCost += u.quantity * (u.unitCost ?? 0)
    if (u.linked) usedLinkedPieces += u.quantity
  }

  /* ---------------- Por mes (los últimos 12, siempre hasta el mes de hoy) ---------------- */
  const keys = monthKeys(now)
  const rows = new Map<string, MonthRow>(
    keys.map((k) => [k, { month: k, repairs: 0, products: 0, spent: 0 }])
  )
  const at = (d: Date | null): MonthRow | undefined => (d ? rows.get(monthKey(d)) : undefined)
  for (const item of input.items) {
    if (item.status === 'cancelled' || !item.deliveredAt) continue
    const row = at(item.deliveredAt)
    if (row) row.repairs += item.finalCost ?? 0
  }
  for (const d of input.deposits) {
    const got = at(d.at)
    if (got) got.repairs += d.amount
    const used = at(d.usedAt)
    if (used) used.repairs -= d.amount
  }
  for (const p of input.products) {
    const bought = at(p.createdAt)
    if (bought) bought.spent += p.purchasePrice * p.originalQuantity + p.partsCost
    for (const s of p.sales) {
      const row = at(s.soldAt)
      if (row) row.products += s.quantity * s.unitPrice
    }
  }
  for (const part of input.parts) {
    if (part.origin !== 'purchased') continue
    const row = at(part.createdAt)
    if (row) row.spent += (part.quantity + part.used) * (part.purchasePrice ?? 0)
  }

  const moneyIn = collected + revenue
  const moneyOut = invested + boughtCost

  return {
    range: { from: r.from?.toISOString() ?? null, to: r.to?.toISOString() ?? null },
    repairs: {
      received,
      cancelled,
      delivered,
      returnedUnrepaired,
      collected: round(collected),
      deposits: round(depositsIn),
      abandoned,
      withoutCost,
      averageTicket: withCostCount > 0 ? round(deliveredCollected / withCostCount) : null,
      partsCost: round(partsCost),
      daysToReady: median(toReady),
      daysToPickup: median(toPickup),
      unrepairable,
      declined,
      warrantyReturns,
      warrantyPartsCost: round(warrantyPartsCost),
      byTechnician: topGroups(byTech),
      byDeviceType: topGroups(byType)
    },
    shop: {
      received: shopReceived,
      open,
      inRepair,
      waiting,
      waitingValue: round(waitingValue),
      waitingWithoutPrice,
      old,
      oldValue: round(oldValue)
    },
    products: {
      unitsSold,
      revenue: round(revenue),
      costOfSold: round(costOfSold),
      profit: round(revenue - costOfSold),
      belowCost,
      invested: round(invested),
      sentToParts,
      sentToPartsCost: round(sentToPartsCost),
      top: top.slice(0, 5),
      stockUnits,
      stockCost: round(stockCost),
      stockExpected: round(stockExpected),
      stockWithoutPrice
    },
    parts: {
      boughtPieces,
      boughtCost: round(boughtCost),
      boughtWithoutPrice,
      usedPieces,
      usedCost: round(usedCost),
      usedLinkedPieces,
      stockPieces,
      stockCost: round(partsStockCost)
    },
    totals: { in: round(moneyIn), out: round(moneyOut), net: round(moneyIn - moneyOut) },
    months: [...rows.values()].map((m) => ({
      month: m.month,
      repairs: round(m.repairs),
      products: round(m.products),
      spent: round(m.spent)
    }))
  }
}
