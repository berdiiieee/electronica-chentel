import { formatDate } from './format'
import type { ClientSearchResult, NoteItem, ServiceNote } from '@/types'

/** "Smartphone Apple iPhone 15" */
export function deviceLabel(item: {
  deviceType?: string | null
  brand?: string | null
  model?: string | null
}): string {
  return [item.deviceType, item.brand, item.model].filter((v) => v && v.trim()).join(' ')
}

/** ID-1012 con un solo aparato; ID-1012-A con varios. */
export function itemCode(
  note: Pick<ServiceNote, 'ticketNumber'>,
  item: { letter: string },
  count: number
): string {
  return count > 1 ? `${note.ticketNumber}-${item.letter}` : note.ticketNumber
}

export function codeOf(
  note: Pick<ServiceNote, 'ticketNumber' | 'items'>,
  item: { letter: string }
): string {
  return itemCode(note, item, note.items.length)
}

/**
 * El aparato ya no está pendiente: entregado, devuelto sin arreglo, cancelado
 * o se quedó en el taller porque no lo recogieron.
 */
export function isItemClosed(item: Pick<NoteItem, 'status' | 'deliveredAt'>): boolean {
  if (['delivered', 'cancelled', 'abandoned'].includes(item.status)) return true
  return item.status === 'unrepairable' && !!item.deliveredAt
}

/** Espera a que el cliente lo recoja. */
export function isItemWaitingPickup(item: Pick<NoteItem, 'status' | 'deliveredAt'>): boolean {
  return item.status === 'completed' || (item.status === 'unrepairable' && !item.deliveredAt)
}

/** Días completos desde que llegó. */
export function daysSince(date: string, now = new Date()): number {
  const ms = now.getTime() - new Date(date).getTime()
  return Math.max(0, Math.floor(ms / 86_400_000))
}

/** A partir de cuántos días en el taller se marca la nota (negritas y reloj, sin color). */
export const LONG_STAY_DAYS = 15
/** Sin entregar y de hace más de estos días: pestaña aparte "+90 días" (igual que el servidor) */
export const OLD_IN_SHOP_DAYS = 90

export function daysLabel(days: number): string {
  if (days === 0) return 'Hoy'
  return days === 1 ? '1 día' : `${days} días`
}

/** Une en español: "A", "A y B", "A, B y C". */
export function joinEs(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/** "Último equipo: Laptop HP Pavilion · ID-1012 · 12/12/2026" */
export function lastDeviceText(client: Partial<Pick<ClientSearchResult, 'serviceNotes'>>): string {
  const note = client.serviceNotes?.[0]
  if (!note) return 'Todavía sin notas'
  const device = joinEs(note.items.map((i) => deviceLabel(i)).filter(Boolean))
  return `Último equipo: ${[device, note.ticketNumber, formatDate(note.date)].filter(Boolean).join(' · ')}`
}
