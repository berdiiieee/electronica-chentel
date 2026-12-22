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

/** Solo los dígitos de un texto. */
export function onlyDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}

/** Recorta y convierte "" en null (para campos opcionales). */
export function cleanOptional(value: string | null | undefined): string | null {
  const v = value?.trim()
  return v ? v : null
}
