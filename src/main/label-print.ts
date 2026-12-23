import type { WebContentsPrintOptions } from 'electron'

/**
 * Cómo se manda la etiqueta de 3-1/2" × 1-1/8" (DYMO 30252) a la impresora.
 * El controlador de DYMO en Windows define la 30252 "parada" (1.125" × 3.5"); si
 * se le manda una hoja acostada de tamaño propio, puede salir en blanco, girada o
 * cortada. Como depende del controlador, se elige en Configuración y cada PC guarda
 * la suya (primera prueba real, 22 dic: la "horizontal" salió en blanco).
 */
export type LabelPrintMode = 'vertical' | 'controlador' | 'horizontal'

export const LABEL_PRINT_MODES: LabelPrintMode[] = ['vertical', 'controlador', 'horizontal']
export const DEFAULT_LABEL_PRINT_MODE: LabelPrintMode = 'vertical'

const WIDTH_MICRONS = Math.round(3.5 * 25400) // 88900
const HEIGHT_MICRONS = Math.round(1.125 * 25400) // 28575

export function isLabelPrintMode(value: unknown): value is LabelPrintMode {
  return typeof value === 'string' && (LABEL_PRINT_MODES as string[]).includes(value)
}

/** Opciones de webContents.print() para la etiqueta (el dibujo siempre es 3.5" × 1.125"). */
export function labelPrintOptions(
  mode: LabelPrintMode,
  printer: string | null
): WebContentsPrintOptions {
  const base: WebContentsPrintOptions = {
    silent: !!printer,
    deviceName: printer ?? undefined,
    printBackground: false,
    margins: { marginType: 'none' }
  }
  switch (mode) {
    case 'vertical':
      // Forma 1: la hoja 30252 como la define el controlador (parada) y el dibujo acostado
      return {
        ...base,
        landscape: true,
        pageSize: { width: HEIGHT_MICRONS, height: WIDTH_MICRONS }
      }
    case 'controlador':
      // Forma 2: el tamaño de hoja que tenga elegido el controlador, con el dibujo acostado
      return { ...base, landscape: true }
    case 'horizontal':
      // Forma 3: hoja acostada de tamaño propio (la primera versión)
      return { ...base, pageSize: { width: WIDTH_MICRONS, height: HEIGHT_MICRONS } }
  }
}

/**
 * Márgenes de la etiqueta en mm. La DYMO no imprime una franja en la orilla
 * (primera prueba real, 22 dic: con 2.5 mm se comía "EL" de "ELECTRÓNICA", la "I"
 * de "ID" y el primer dígito del teléfono, todo del lado izquierdo). Cada PC guarda
 * los suyos y se ajustan en Configuración con la etiqueta de prueba (trae un marco).
 */
export interface LabelMargins {
  left: number
  right: number
}

export const DEFAULT_LABEL_MARGINS: LabelMargins = { left: 6.5, right: 2 }
export const LABEL_MARGIN_LIMITS = { min: 0, max: 15, step: 0.5 }

export function normalizeLabelMargins(value: unknown): LabelMargins {
  const v = (value ?? {}) as Partial<Record<keyof LabelMargins, unknown>>
  const fix = (n: unknown, fallback: number): number => {
    const x = typeof n === 'number' && Number.isFinite(n) ? n : fallback
    const clamped = Math.min(LABEL_MARGIN_LIMITS.max, Math.max(LABEL_MARGIN_LIMITS.min, x))
    return Math.round(clamped / LABEL_MARGIN_LIMITS.step) * LABEL_MARGIN_LIMITS.step
  }
  return {
    left: fix(v.left, DEFAULT_LABEL_MARGINS.left),
    right: fix(v.right, DEFAULT_LABEL_MARGINS.right)
  }
}
