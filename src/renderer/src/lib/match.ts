import { normalizeText } from './format'
import { looksLikePhone, phoneDigits } from './phone'

/** Lo escrito en un buscador, por palabras: "López, Ángel" → ["lopez", "angel"] */
export function searchWords(query: string): string[] {
  return normalizeText(query)
    .split(/[\s,;]+/)
    .filter(Boolean)
}

/**
 * Lo mismo cuando también se busca por teléfono: uno con espacios o guiones ("867 123-4567")
 * cuenta como una sola palabra. Igual que en el servidor: server/src/lib/text.ts
 */
export function queryWords(query: string): string[] {
  return looksLikePhone(query) ? [phoneDigits(query)] : searchWords(query)
}

export const isNumber = (word: string): boolean => /^\d+$/.test(word)

/**
 * Qué tan bien coincide un texto con lo escrito (menor es mejor), o null si le falta alguna
 * palabra. Igual que server/src/lib/text.ts → matchRank (ahí se explica el orden).
 */
export function matchRank(text: string, words: string[]): number | null {
  const clean = normalizeText(text)
  if (clean === words.join(' ')) return 0
  const parts = clean.split(/[^a-z0-9]+/)
  let worst = 0
  for (const w of words) {
    if (!clean.includes(w)) return null
    const how = parts.includes(w) ? 0 : parts.some((p) => p.startsWith(w)) ? 1 : 2
    worst = Math.max(worst, how)
  }
  return 1 + worst * 2 + (clean.startsWith(words[0] ?? '') ? 0 : 1)
}

/**
 * Lo que coincide con lo escrito, lo mejor primero; entre iguales se respeta el orden en que
 * venían (marcas y fallas ya llegan por las más usadas). Las palabras van en cualquier orden:
 * "hp i5" encuentra "Laptop HP Pavilion i5". Sin nada escrito, todo tal cual.
 */
export function bestMatches<T>(
  items: readonly T[],
  query: string,
  textOf: (item: T) => string
): T[] {
  const words = searchWords(query)
  if (words.length === 0) return [...items]
  return items
    .map((item) => ({ item, rank: matchRank(textOf(item), words) }))
    .filter((x): x is { item: T; rank: number } => x.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.item)
}
