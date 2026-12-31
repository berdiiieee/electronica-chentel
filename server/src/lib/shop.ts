/**
 * Lo que sigue en el taller de lo que ENTRÓ en un periodo (por la fecha de la nota). La misma
 * cuenta sale en "En el taller" de Estadísticas y en la barra de pendientes de Notas: por eso
 * vive en un solo lugar y sin base de datos.
 *
 * Cuenta aparatos, no notas. Va por periodo porque las notas viejas del programa anterior nunca
 * se cerraron: contadas todas juntas, no dejaban ver lo que de verdad falta.
 */
import { isItemClosed, isItemWaitingPickup, oldInShopCutoff } from './note-status'

export interface Range {
  /** Incluida; null = desde siempre */
  from: Date | null
  /** No incluida; null = hasta hoy */
  to: Date | null
}

export function inRange(d: Date | null, r: Range): boolean {
  if (!d) return false
  if (r.from && d < r.from) return false
  if (r.to && d >= r.to) return false
  return true
}

export interface ShopItem {
  status: string
  /** Fecha de la nota (cuándo se recibió) */
  receivedAt: Date
  deliveredAt: Date | null
  notifiedAt?: Date | null
  remindedAt?: Date | null
}

export interface ShopCount {
  /** Entraron en el periodo (sin los cancelados) */
  received: number
  /** De esos, siguen sin entregar: inRepair + toNotify + notPicked */
  open: number
  inRepair: number
  /** Esperan al cliente (listos o sin arreglo): toNotify + notPicked */
  waiting: number
  /** Esperan al cliente y todavía no se le avisa */
  toNotify: number
  /** Ya se le avisó y no ha pasado */
  notPicked: number
  /** De los que siguen, los de más de 90 días */
  old: number
}

export function countShop(items: ShopItem[], range: Range, now: Date = new Date()): ShopCount {
  const cutoff = oldInShopCutoff(now)
  const n: ShopCount = {
    received: 0,
    open: 0,
    inRepair: 0,
    waiting: 0,
    toNotify: 0,
    notPicked: 0,
    old: 0
  }
  for (const item of items) {
    if (item.status === 'cancelled' || !inRange(item.receivedAt, range)) continue
    n.received += 1
    if (isItemClosed(item)) continue
    n.open += 1
    if (isItemWaitingPickup(item)) {
      n.waiting += 1
      if (item.notifiedAt || item.remindedAt) n.notPicked += 1
      else n.toNotify += 1
    } else n.inRepair += 1
    if (item.receivedAt < cutoff) n.old += 1
  }
  return n
}
