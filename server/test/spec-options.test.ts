import { describe, expect, it } from 'vitest'
import { labelSchema } from '../src/lib/label-data'
import { normalizeText } from '../src/lib/text'
import {
  CPU_OPTIONS,
  MODEL_OPTIONS,
  OS_OPTIONS,
  RAM_OPTIONS,
  STORAGE_OPTIONS
} from '../../src/renderer/src/components/labels/spec-options'

describe('sugerencias de laptop y PC (pocas y generales)', () => {
  it('modelo: solo la línea, sin números ni códigos', () => {
    expect(MODEL_OPTIONS.filter((m) => /\d/.test(m))).toEqual([])
    expect(MODEL_OPTIONS.length).toBeLessThanOrEqual(40)
  })

  it('modelo: con la marca escrita se ven todas sus líneas (la lista enseña 8)', () => {
    const byBrand = new Map<string, number>()
    for (const [brand] of MODEL_OPTIONS.map((m) => m.split(' ')))
      byBrand.set(brand, (byBrand.get(brand) ?? 0) + 1)
    expect([...byBrand].filter(([, lines]) => lines > 8)).toEqual([])
  })

  it('el procesador siempre lleva su marca', () => {
    expect(CPU_OPTIONS.filter((c) => !/^(?:Intel|AMD) /.test(c))).toEqual([])
  })

  it.each([
    ['model', MODEL_OPTIONS],
    ['cpu', CPU_OPTIONS],
    ['ram', RAM_OPTIONS],
    ['storage', STORAGE_OPTIONS],
    ['os', OS_OPTIONS]
  ])('%s: sin repetidos y todos caben en la etiqueta', (field, options) => {
    expect(new Set(options.map(normalizeText)).size).toBe(options.length)
    const wrong = options.filter(
      (value) => !labelSchema.safeParse({ kind: 'laptop', [field]: value }).success
    )
    expect(wrong).toEqual([])
  })
})
