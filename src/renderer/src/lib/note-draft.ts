import { emptyItem, itemHasData, type DraftItem } from '../components/notes/draft-item'
import { EMPTY_CLIENT, type NoteClient } from './note-client'

/**
 * La nota que se quedó a medias (se cerró el programa, se fue la luz): solo en esta PC, por 24
 * horas. Al salir a propósito o al guardarla se borra.
 */

const KEY = 'chentel-note-draft'
const MAX_AGE = 24 * 60 * 60 * 1000

export interface NoteDraft {
  /** Cuándo se escribió lo último */
  savedAt: number
  client: NoteClient
  items: DraftItem[]
  deposit: string
  sendWhatsApp: boolean
  receivedById: string | null
}

export const draftHasData = (d: Pick<NoteDraft, 'client' | 'items' | 'deposit'>): boolean =>
  d.client.name.trim() !== '' ||
  d.client.phone !== '' ||
  d.items.some(itemHasData) ||
  d.deposit.trim() !== ''

export function readNoteDraft(now = Date.now()): NoteDraft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<NoteDraft> | null
    if (!saved?.savedAt || !saved.client || !saved.items?.length) return null
    if (now - saved.savedAt > MAX_AGE) {
      localStorage.removeItem(KEY)
      return null
    }
    const draft: NoteDraft = {
      savedAt: saved.savedAt,
      client: { ...EMPTY_CLIENT, ...saved.client },
      // Las claves son de aquella vez: con unas nuevas no se repiten
      items: saved.items.map((it) => ({ ...it, key: emptyItem().key })),
      deposit: saved.deposit ?? '',
      sendWhatsApp: saved.sendWhatsApp ?? true,
      receivedById: saved.receivedById ?? null
    }
    return draftHasData(draft) ? draft : null
  } catch {
    return null
  }
}

/** null: ya no hay ninguna a medias */
export function saveNoteDraft(draft: NoteDraft | null): void {
  try {
    if (!draft) localStorage.removeItem(KEY)
    else
      localStorage.setItem(
        KEY,
        JSON.stringify({ ...draft, client: { ...draft.client, undo: null } })
      )
  } catch {
    // Sin espacio: se sigue llenando la nota igual, solo que sin borrador
  }
}

/** "de las 3:40 p.m.", "de ayer a las 7:15 p.m." */
export function draftTime(savedAt: number, now = new Date()): string {
  const date = new Date(savedAt)
  const time = date.toLocaleTimeString('es-MX', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  })
  const las = /^1:/.test(time) ? 'la' : 'las'
  return date.toDateString() === now.toDateString()
    ? `de ${las} ${time}`
    : `de ayer a ${las} ${time}`
}
