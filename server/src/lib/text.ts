/** Texto para comparar y buscar: sin acentos, en minúsculas y sin espacios de más. */
export function normalizeText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Une varios campos en un solo texto normalizado para buscar. */
export function buildSearchText(...parts: Array<string | null | undefined>): string {
  return normalizeText(parts.filter((p) => p && p.trim()).join(' '))
}

/** Lo escrito en un buscador, por palabras: "López, Ángel" → ["lopez", "angel"] */
export function searchWords(query: string | null | undefined): string[] {
  return normalizeText(query)
    .split(/[\s,;]+/)
    .filter(Boolean)
}

/**
 * Qué tan bien coincide un texto con lo escrito (menor es mejor), o null si le falta alguna
 * palabra. Van en cualquier orden. Primero lo que es justo eso ("Ángel"), luego lo que trae la
 * palabra completa ("Ángel López"), lo que así empieza ("Ángeles") y al final lo que la trae en
 * medio ("Evangelina"); en cada grupo, antes lo que empieza con lo escrito.
 * Igual que en la pantalla: src/renderer/src/lib/match.ts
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

/** Solo los dígitos de un texto. */
export function onlyDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}

/**
 * Los dígitos de un teléfono, sin lo que a veces lleva antes de sus 10 ("+52", "+52 1", "044",
 * "01", "+1"). Igual que en la pantalla: src/renderer/src/lib/phone.ts
 */
export function phoneDigits(value: string | null | undefined): string {
  return onlyDigits(value).replace(/^(?:521|52|1|01|044|045)(?=\d{10}$)/, '')
}

/**
 * Lo escrito en el buscador de Notas o de Clientes, por palabras. Un teléfono con espacios o
 * guiones ("867 123-4567") cuenta como una sola.
 */
export function queryWords(query: string): string[] {
  const isPhone = /\d/.test(query) && /^[\d\s()+.-]+$/.test(query)
  return isPhone ? [phoneDigits(query)] : searchWords(query)
}

export const isNumber = (word: string): boolean => /^\d+$/.test(word)

/** Recorta y convierte "" en null (para campos opcionales). */
export function cleanOptional(value: string | null | undefined): string | null {
  const v = value?.trim()
  return v ? v : null
}
