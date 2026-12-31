/**
 * Reglas de los aparatos de una nota (sin base de datos, para poder probarlas).
 *
 * Estados de un aparato: pending (en taller) | completed (listo) | delivered |
 * unrepairable (no tiene arreglo) | cancelled | abandoned (no lo recogieron: se quedó en
 * el taller, para partes o venta).
 * Un aparato "sin arreglo" sigue físicamente en el taller hasta que se le
 * regresa al cliente (deliveredAt), así que cuenta como "esperando al cliente".
 */
import { buildSearchText, onlyDigits } from './text'

export interface ItemState {
  status: string
  deliveredAt?: Date | string | null
}

export type NoteSummaryStatus = 'pending' | 'completed' | 'delivered' | 'cancelled'

/**
 * Lo que lleva más de estos días sin entregarse va aparte en la lista ("+90 días"):
 * suelen ser equipos olvidados, entregados sin marcar o que dejaron.
 */
export const OLD_IN_SHOP_DAYS = 90

/** Fecha de recibido antes de la cual una nota sin entregar ya cuenta como "+90 días". */
export function oldInShopCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - OLD_IN_SHOP_DAYS * 24 * 60 * 60 * 1000)
}

/** El aparato ya no está pendiente (se entregó, se devolvió, se canceló o se quedó en el taller). */
export function isItemClosed(item: ItemState): boolean {
  if (item.status === 'delivered' || item.status === 'cancelled' || item.status === 'abandoned')
    return true
  return item.status === 'unrepairable' && !!item.deliveredAt
}

/** El aparato espera a que el cliente lo recoja (listo, o sin arreglo y no devuelto). */
export function isItemWaitingPickup(item: ItemState): boolean {
  if (item.status === 'completed') return true
  return item.status === 'unrepairable' && !item.deliveredAt
}

/** Se le puede entregar al cliente desde la pantalla de Entregar. */
export function isItemDeliverable(item: ItemState): boolean {
  return !isItemClosed(item)
}

/**
 * Estado de la nota completa, para las pestañas de la lista:
 * - pending ("En taller") si algún aparato sigue en reparación;
 * - completed ("Listos") si ya ninguno está en reparación pero falta entregar alguno;
 * - cancelled si ninguno se le entregó al cliente (todos cancelados o que se quedaron en el
 *   taller): no salen en "Entregados";
 * - delivered en cualquier otro caso (todos entregados, devueltos o cancelados).
 */
export function summarizeNoteStatus(items: ItemState[]): NoteSummaryStatus {
  if (items.length === 0) return 'cancelled'
  if (items.some((i) => i.status === 'pending')) return 'pending'
  if (items.some(isItemWaitingPickup)) return 'completed'
  if (items.every((i) => i.status === 'cancelled' || i.status === 'abandoned')) return 'cancelled'
  return 'delivered'
}

/** Siguiente letra libre (A, B, … Z). */
export function nextLetter(used: string[]): string {
  const taken = new Set(used.map((l) => l.toUpperCase()))
  for (let c = 65; c <= 90; c++) {
    const l = String.fromCharCode(c)
    if (!taken.has(l)) return l
  }
  throw new Error('Una nota no puede tener más de 26 aparatos')
}

/**
 * Código visible de un aparato: ID-1012-A si la nota se hizo con varios (aunque ya quede uno: es lo
 * que dice su etiqueta); si no, solo el folio.
 */
export function itemCode(
  note: { ticketNumber: string; lettered: boolean },
  item: { letter: string }
): string {
  const { ticketNumber } = note
  const { letter } = item
  return note.lettered ? `${ticketNumber}-${letter}` : ticketNumber
}

/**
 * El ID como se escribe a mano: "1012", "ID-1012", "id 1012b" o "1012-B" → folio 1012 y letra B.
 * null si no puede ser el de una nota (más de 9 dígitos es un teléfono).
 */
export function parseNoteCode(text: string): { seq: number; letter: string | null } | null {
  const m = /^(?:id\s*-?\s*)?(\d{1,9})(?:\s*-?\s*([a-z]))?$/i.exec(text.trim())
  return m && { seq: Number(m[1]), letter: m[2]?.toUpperCase() ?? null }
}

/**
 * Texto de búsqueda de la nota: folio y datos de todos sus aparatos. Con
 * letras incluye "id-1012-b" y "1012b" para encontrar uno por su código.
 */
export function noteSearchText(
  { ticketNumber, lettered }: { ticketNumber: string; lettered: boolean },
  items: Array<{
    letter: string
    deviceType?: string | null
    brand: string
    model?: string | null
    serialNumber?: string | null
    defect: string
  }>
): string {
  const digits = onlyDigits(ticketNumber)
  const parts: Array<string | null | undefined> = [ticketNumber]
  for (const it of items) {
    if (lettered) parts.push(`${ticketNumber}-${it.letter}`, `${digits}${it.letter}`)
    parts.push(it.deviceType, it.brand, it.model, it.serialNumber, it.defect)
  }
  return buildSearchText(...parts)
}
