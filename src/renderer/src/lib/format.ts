/** Formatos compartidos (es-MX) para dinero, fechas y teléfonos. */

export function formatMoney(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}

export function formatDate(d: string | Date | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  })
}

export function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * Lo que queda de un número al escribirlo o pegarlo: "$1,500.50" → "1500.50". Sin letras ni signos,
 * y con los decimales que se acepten.
 */
export function cleanNumber(text: string, decimals = 0): string {
  const [whole, ...rest] = text.replace(/[^\d.]/g, '').split('.')
  if (decimals === 0 || rest.length === 0) return whole
  return `${whole || '0'}.${rest.join('').slice(0, decimals)}`
}

/** Solo los dígitos de un texto. */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '')
}

/** 8671234567 → "867 123 4567" (más fácil de leer y dictar). Vacío: "Sin teléfono". */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return 'Sin teléfono'
  const d = onlyDigits(phone)
  if (d.length !== 10) return phone
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`
}

/** Quita acentos y pasa a minúsculas, para comparar sin importar cómo se escribió. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Une una lista en español: ["a","b","c"] → "a, b y c" */
export function joinEs(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/** "Cargador,, control , Cargador" → ["Cargador", "control"]: sin vacíos ni repetidos. */
export function splitList(text: string | null | undefined): string[] {
  const seen = new Set<string>()
  return (text ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => {
      const key = normalizeText(p)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

/** La misma lista, bien escrita: "Cargador, control" (sin coma al final). */
export function cleanList(text: string | null | undefined): string {
  return splitList(text).join(', ')
}
