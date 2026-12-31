import { beforeEach, describe, expect, it } from 'vitest'
import { emptyItem } from '../../src/renderer/src/components/notes/draft-item'
import { EMPTY_CLIENT } from '../../src/renderer/src/lib/note-client'
import { draftTime, readNoteDraft, saveNoteDraft } from '../../src/renderer/src/lib/note-draft'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k)
} as Storage

const HOUR = 3_600_000
const draft = (savedAt: number, name = 'Ana'): Parameters<typeof saveNoteDraft>[0] => ({
  savedAt,
  client: { ...EMPTY_CLIENT, name },
  items: [{ ...emptyItem(), brand: name && 'HP' }],
  deposit: '',
  sendWhatsApp: true,
  receivedById: null
})

describe('borrador de Nueva nota', () => {
  beforeEach(() => store.clear())

  it('se recupera, con claves nuevas para sus aparatos', () => {
    const saved = draft(Date.now())
    saveNoteDraft(saved)
    const read = readNoteDraft()
    expect(read?.client.name).toBe('Ana')
    expect(read?.items[0].brand).toBe('HP')
    expect(read?.items[0].key).not.toBe(saved?.items[0].key)
  })

  it('dura 24 horas', () => {
    const now = Date.now()
    saveNoteDraft(draft(now - 23 * HOUR))
    expect(readNoteDraft(now)).not.toBeNull()
    saveNoteDraft(draft(now - 25 * HOUR))
    expect(readNoteDraft(now)).toBeNull()
    expect(store.size).toBe(0)
  })

  it('vacío, borrado o dañado: no ofrece nada', () => {
    saveNoteDraft(draft(Date.now(), ''))
    expect(readNoteDraft()).toBeNull()
    saveNoteDraft(null)
    expect(readNoteDraft()).toBeNull()
    store.set('chentel-note-draft', '{"savedAt":1,')
    expect(readNoteDraft()).toBeNull()
  })

  it('dice de cuándo es', () => {
    const now = new Date(2026, 11, 31, 16, 0)
    expect(draftTime(new Date(2026, 11, 31, 15, 40).getTime(), now)).toMatch(/^de las 3:40/)
    expect(draftTime(new Date(2026, 11, 31, 13, 5).getTime(), now)).toMatch(/^de la 1:05/)
    expect(draftTime(new Date(2026, 11, 30, 19, 15).getTime(), now)).toMatch(/^de ayer a las 7:15/)
  })
})
