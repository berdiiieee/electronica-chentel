/**
 * Preferencias de ESTA computadora (no se comparten entre PCs):
 * tamaño de letra, si la etiqueta sale sola al guardar, último técnico que recibió y último que reparó (casi nunca es el mismo).
 */

export type FontSize = 'compact' | 'normal' | 'large' | 'xlarge'

const FONT_SIZE_KEY = 'chentel-font-size'
const LAST_TECH_KEY = 'chentel-last-technician'
const LAST_REPAIRER_KEY = 'chentel-last-repairer'
const AUTO_LABEL_KEY = 'chentel-auto-label'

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

/** El último que RECIBIÓ un equipo en esta PC */
export function getLastTechnicianId(): string | null {
  return localStorage.getItem(LAST_TECH_KEY)
}

export function setLastTechnicianId(id: string): void {
  localStorage.setItem(LAST_TECH_KEY, id)
}

/** El último que REPARÓ */
export function getLastRepairerId(): string | null {
  return localStorage.getItem(LAST_REPAIRER_KEY)
}

export function setLastRepairerId(id: string): void {
  localStorage.setItem(LAST_REPAIRER_KEY, id)
}

/** Cuántas copias de la etiqueta salen solas al guardar una nota (0: ninguna, la de fábrica) */
export type AutoLabel = 0 | 1 | 2

export function getAutoLabel(): AutoLabel {
  const v = Number(localStorage.getItem(AUTO_LABEL_KEY))
  return v === 1 || v === 2 ? v : 0
}

export function setAutoLabel(copies: AutoLabel): void {
  localStorage.setItem(AUTO_LABEL_KEY, String(copies))
}
