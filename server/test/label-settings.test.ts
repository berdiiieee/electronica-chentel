import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LABEL_SETTINGS,
  maxLabelScale,
  normalizeLabelMargins,
  normalizeLabelSettings
} from '../../src/main/label-print'

describe('ajustes de la etiqueta DYMO', () => {
  it('lo guardado por la versión anterior (solo izquierdo y derecho) conserva esos dos lados', () => {
    expect(normalizeLabelMargins({ left: 7, right: 3 })).toEqual({
      top: 1.5,
      right: 3,
      bottom: 1.5,
      left: 7
    })
  })

  it('sin nada guardado usa lo de fábrica', () => {
    expect(normalizeLabelSettings(undefined)).toEqual(DEFAULT_LABEL_SETTINGS)
    expect(normalizeLabelSettings({ design: 'otro', scale: 'x' })).toEqual(DEFAULT_LABEL_SETTINGS)
  })

  it('redondea al paso y no deja salirse de los límites', () => {
    const s = normalizeLabelSettings({
      design: 'renglones',
      scale: 512,
      margins: { top: -3, right: 2.26, bottom: 99, left: 6.4 }
    })
    expect(s.design).toBe('renglones')
    expect(s.scale).toBe(130)
    expect(s.margins).toEqual({ top: 0, right: 2.5, bottom: 10, left: 6.5 })
  })

  it('con los márgenes de fábrica, el 100 % cabe en los dos diseños', () => {
    for (const design of ['columnas', 'renglones'] as const)
      expect(maxLabelScale(design, DEFAULT_LABEL_SETTINGS.margins)).toBeGreaterThanOrEqual(100)
  })

  it('más margen arriba y abajo baja lo más grande que cabe (y nunca queda en menos del mínimo)', () => {
    const base = DEFAULT_LABEL_SETTINGS.margins
    const wide = { ...base, top: 5, bottom: 5 }
    expect(maxLabelScale('columnas', wide)).toBeLessThan(maxLabelScale('columnas', base))
    expect(maxLabelScale('columnas', { ...base, top: 10, bottom: 10 })).toBe(70)
  })
})
