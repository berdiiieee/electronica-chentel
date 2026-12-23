/**
 * Preferencias de ESTA computadora (no se comparten entre PCs):
 * tamaño de letra y último técnico que recibió.
 */

export type FontSize = 'compact' | 'normal' | 'large' | 'xlarge'

const FONT_SIZE_KEY = 'chentel-font-size'
const LAST_TECH_KEY = 'chentel-last-technician'

/** "Compacto" es el de fábrica: en una pantalla de 1080p caben más notas sin bajar. */
export const FONT_SIZE_OPTIONS: { value: FontSize; label: string; px: number }[] = [
  { value: 'compact', label: 'Compacto', px: 14 },
  { value: 'normal', label: 'Normal', px: 16 },
  { value: 'large', label: 'Grande', px: 18 },
  { value: 'xlarge', label: 'Muy grande', px: 20 }
]

export function getFontSize(): FontSize {
  const v = localStorage.getItem(FONT_SIZE_KEY)
  return v === 'normal' || v === 'large' || v === 'xlarge' ? v : 'compact'
}

export function applyFontSize(size: FontSize = getFontSize()): void {
  document.documentElement.dataset.fontSize = size
}

export function setFontSize(size: FontSize): void {
  localStorage.setItem(FONT_SIZE_KEY, size)
  applyFontSize(size)
}

export function getLastTechnicianId(): string | null {
  return localStorage.getItem(LAST_TECH_KEY)
}

export function setLastTechnicianId(id: string): void {
  localStorage.setItem(LAST_TECH_KEY, id)
}
