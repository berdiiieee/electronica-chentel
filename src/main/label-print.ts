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
 * Márgenes de la etiqueta en mm, por lado. La DYMO no imprime una franja en la
 * orilla (primera prueba real, 22 dic: con 2.5 mm se comía "EL" de "ELECTRÓNICA",
 * la "I" de "ID" y el primer dígito del teléfono, todo del lado izquierdo; con 1 mm
 * arriba y abajo se cortaba el ID). Cada PC guarda los suyos y se ajustan en
 * Configuración con la etiqueta de prueba (trae un marco).
 */
export interface LabelMargins {
  top: number
  right: number
  bottom: number
  left: number
}

export const LABEL_SIDES = ['top', 'right', 'bottom', 'left'] as const
export const DEFAULT_LABEL_MARGINS: LabelMargins = { top: 1.5, right: 2, bottom: 1.5, left: 6.5 }
export const LABEL_MARGIN_LIMITS = { min: 0, max: 10, step: 0.5 }

/**
 * Diseño de la etiqueta del aparato:
 * - columnas: como la primera versión (encabezado; ID y teléfono a la izquierda,
 *   nombre, aparato y falla a la derecha). La que se veía mejor.
 * - renglones: ID y teléfono arriba, y abajo un renglón para cada dato.
 * Los tamaños son fijos: todas las etiquetas salen iguales (la de prueba también);
 * solo se achica un renglón que no cabe a lo ancho, como un nombre muy largo.
 */
export type LabelDesign = 'columnas' | 'renglones'
export const LABEL_DESIGNS: LabelDesign[] = ['columnas', 'renglones']

/** Tamaño de letra en %, igual para todos los textos de la etiqueta */
export const LABEL_SCALE_LIMITS = { min: 70, max: 130, step: 5 }

export interface LabelSettings {
  design: LabelDesign
  /** % del tamaño de letra (100 = el de fábrica) */
  scale: number
  margins: LabelMargins
}

export const DEFAULT_LABEL_SETTINGS: LabelSettings = {
  design: 'columnas',
  scale: 100,
  margins: DEFAULT_LABEL_MARGINS
}

function clampStep(
  n: unknown,
  fallback: number,
  limits: { min: number; max: number; step: number }
): number {
  const x = typeof n === 'number' && Number.isFinite(n) ? n : fallback
  const clamped = Math.min(limits.max, Math.max(limits.min, x))
  return Math.round(clamped / limits.step) * limits.step
}

/** Acepta lo guardado por versiones anteriores (solo izquierdo y derecho). */
export function normalizeLabelMargins(value: unknown): LabelMargins {
  const v = (value ?? {}) as Partial<Record<keyof LabelMargins, unknown>>
  const out = { ...DEFAULT_LABEL_MARGINS }
  for (const side of LABEL_SIDES)
    out[side] = clampStep(v[side], DEFAULT_LABEL_MARGINS[side], LABEL_MARGIN_LIMITS)
  return out
}

export function normalizeLabelSettings(value: unknown): LabelSettings {
  const v = (value ?? {}) as Partial<Record<keyof LabelSettings, unknown>>
  return {
    design: LABEL_DESIGNS.includes(v.design as LabelDesign)
      ? (v.design as LabelDesign)
      : DEFAULT_LABEL_SETTINGS.design,
    scale: clampStep(v.scale, DEFAULT_LABEL_SETTINGS.scale, LABEL_SCALE_LIMITS),
    margins: normalizeLabelMargins(v.margins)
  }
}

const LABEL_HEIGHT_IN = 1.125
const PT_PER_MM = 72 / 25.4

/*
 * Tamaños de referencia (pt, al 100 %) y lo alto que ocupa cada diseño. El alto
 * no depende de lo que diga la etiqueta (la falla siempre cuenta como 2 líneas),
 * así que con los mismos ajustes todas las etiquetas salen iguales.
 */
export const LABEL_SIZES = {
  columnas: { head: 6.5, code: 22, phone: 14, name: 12, device: 11, defect: 9.5 },
  renglones: { code: 18, phone: 13, name: 10.5, device: 10, defect: 8, foot: 5.5 }
} as const
export const LABEL_LINE = { tight: 1, normal: 1.15, loose: 1.2 }

/** Alto que ocupa el contenido (pt) con la escala s: parte que crece con la letra + fija */
const HEIGHT_MODEL: Record<LabelDesign, { perScale: number; fixed: number }> = {
  columnas: {
    // encabezado + lo más alto de las dos columnas (la derecha: nombre, aparato y 2 de falla)
    perScale:
      LABEL_SIZES.columnas.head * LABEL_LINE.normal +
      Math.max(
        LABEL_SIZES.columnas.code * LABEL_LINE.tight +
          LABEL_SIZES.columnas.phone * LABEL_LINE.normal,
        (LABEL_SIZES.columnas.name +
          LABEL_SIZES.columnas.device +
          LABEL_SIZES.columnas.defect * 2) *
          LABEL_LINE.loose
      ),
    // borde y espacio del encabezado, espacio arriba del cuerpo, espacio entre ID y teléfono
    fixed: 1 + 0.6 + 1.5 + 1.5
  },
  renglones: {
    perScale:
      Math.max(LABEL_SIZES.renglones.code, LABEL_SIZES.renglones.phone) * LABEL_LINE.tight +
      (LABEL_SIZES.renglones.name +
        LABEL_SIZES.renglones.device +
        LABEL_SIZES.renglones.defect * 2 +
        LABEL_SIZES.renglones.foot) *
        LABEL_LINE.normal,
    // espacio y raya bajo el ID
    fixed: 1 + 0.75
  }
}

/** El % más grande que cabe a lo alto con esos márgenes (múltiplo del paso, con holgura) */
export function maxLabelScale(design: LabelDesign, margins: LabelMargins): number {
  const available = LABEL_HEIGHT_IN * 72 - (margins.top + margins.bottom) * PT_PER_MM
  const model = HEIGHT_MODEL[design]
  const fit = ((available - model.fixed) / model.perScale) * 0.97 * 100
  const step = LABEL_SCALE_LIMITS.step
  return Math.max(LABEL_SCALE_LIMITS.min, Math.floor(fit / step) * step)
}

/**
 * Si el aviso de webContents.print() quiere decir que se canceló el diálogo de imprimir.
 * En Windows dice "cancelled"; en Mac, "Print job canceled". Cancelar no es un error.
 */
export function isPrintCancel(reason: string | undefined): boolean {
  return !!reason && /cancel/i.test(reason)
}
