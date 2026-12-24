import { onlyDigits } from './format'

/** Los teléfonos se guardan con 10 dígitos, sin lada de país. */
export const PHONE_LENGTH = 10

/**
 * Los dígitos de un teléfono, sin lo que a veces lleva antes de sus 10 ("+52", "+52 1", "044",
 * "01", "+1"). Igual que en el servidor: server/src/lib/text.ts
 */
export function phoneDigits(text: string): string {
  return onlyDigits(text).replace(/^(?:521|52|1|01|044|045)(?=\d{10}$)/, '')
}

/** Puros números, espacios y guiones: un teléfono (o un pedazo), no un nombre */
export const looksLikePhone = (text: string): boolean =>
  /\d/.test(text) && /^[\d\s()+.-]+$/.test(text)

/** Los dígitos como se van escribiendo: "86712345" → "867 123 45" */
export function groupDigits(digits: string): string {
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join(' ')
}

export interface PhoneEdit {
  digits: string
  /** Después de cuántos dígitos queda el cursor */
  caret: number
  /** Si se pegó con lada de país, de dónde es */
  country?: 'mx' | 'us'
}

/**
 * Lo que queda en un campo de teléfono después de escribir, borrar o pegar. Dice también dónde va
 * el cursor: al corregir un dígito de en medio no debe brincar al final.
 */
export function editPhone(
  /** Los dígitos que tenía */
  before: string,
  /** Lo que quedó en el campo, con el cursor en `caret` */
  text: string,
  caret: number,
  /** Se borró hacia adelante (Supr) */
  forward = false
): PhoneEdit {
  const all = onlyDigits(text)
  const digits = phoneDigits(text)
  const cut = all.length - digits.length
  const at = Math.max(onlyDigits(text.slice(0, caret)).length - cut, 0)

  // Solo se borró un espacio, que se pone solo: se quería borrar el dígito de junto
  if (digits === before && text.length < groupDigits(before).length) {
    const i = forward ? at : at - 1
    return { digits: before.slice(0, i) + before.slice(i + 1), caret: i }
  }
  // Ya tenía los 10: uno de más no entra, y el último no se pierde
  if (before.length === PHONE_LENGTH && digits.length === PHONE_LENGTH + 1)
    return { digits: before, caret: at - 1 }
  return {
    digits: digits.slice(0, PHONE_LENGTH),
    caret: Math.min(at, PHONE_LENGTH),
    ...(cut > 0 && { country: cut === 1 ? 'us' : 'mx' })
  }
}
