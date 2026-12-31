import { describe, expect, it } from 'vitest'
import {
  dayKey,
  monthsInRange,
  periodName,
  periodRange,
  pickPeriod,
  stepPeriod,
  type Period
} from '../../src/renderer/src/lib/period'

/** Jueves 31 de diciembre de 2026, a media tarde */
const NOW = new Date(2026, 11, 31, 16, 30)
const days = (p: Period, now = NOW): [string | null, string | null] => {
  const r = periodRange(p, now)
  return [r.from && dayKey(r.from), r.to && dayKey(r.to)]
}

describe('periodos', () => {
  it('la semana empieza en lunes, también si hoy es domingo o lunes', () => {
    expect(days({ kind: 'week' })).toEqual(['2026-12-28', '2027-01-01'])
    expect(days({ kind: 'week' }, new Date(2027, 0, 3, 9))).toEqual(['2026-12-28', '2027-01-04'])
    expect(days({ kind: 'week' }, new Date(2027, 0, 4, 9))).toEqual(['2027-01-04', '2027-01-05'])
  })

  it('una semana que cruza de año dice los dos años', () => {
    const now = new Date(2027, 0, 20, 12)
    const p = pickPeriod('week', new Date(2027, 0, 2), now)
    expect(p).toEqual({ kind: 'picked', unit: 'week', date: '2026-12-28' })
    expect(days(p, now)).toEqual(['2026-12-28', '2027-01-04'])
    expect(periodName(p, now)).toBe('Semana del 28 de diciembre de 2026 al 3 de enero de 2027')
  })

  it('los nombres se leen como se dicen', () => {
    expect(periodName(pickPeriod('week', new Date(2026, 11, 16), NOW), NOW)).toBe(
      'Semana del 14 al 20 de diciembre'
    )
    expect(periodName(pickPeriod('week', new Date(2026, 11, 2), NOW), NOW)).toBe(
      'Semana del 30 de noviembre al 6 de diciembre'
    )
    expect(periodName(pickPeriod('week', new Date(2025, 5, 11), NOW), NOW)).toBe(
      'Semana del 9 al 15 de junio de 2025'
    )
    expect(periodName(pickPeriod('month', new Date(2026, 10, 9), NOW), NOW)).toBe(
      'Noviembre de 2026'
    )
    expect(periodName(pickPeriod('day', new Date(2026, 11, 14), NOW), NOW)).toMatch(
      /^Lunes,? 14 de diciembre$/
    )
  })

  it('el día, la semana y el mes de hoy son "Hoy", "Esta semana" y "Este mes"', () => {
    expect(pickPeriod('day', NOW, NOW)).toEqual({ kind: 'today' })
    expect(pickPeriod('week', new Date(2026, 11, 28), NOW)).toEqual({ kind: 'week' })
    expect(pickPeriod('month', new Date(2026, 11, 1), NOW)).toEqual({ kind: 'month' })
  })

  it('las flechas van de una en una y no pasan de hoy', () => {
    const last = stepPeriod({ kind: 'week' }, -1, NOW)
    expect(last).toEqual({ kind: 'picked', unit: 'week', date: '2026-12-21' })
    expect(stepPeriod(last as Period, 1, NOW)).toEqual({ kind: 'week' })
    expect(stepPeriod({ kind: 'week' }, 1, NOW)).toBeNull()
    expect(stepPeriod({ kind: 'today' }, 1, NOW)).toBeNull()
    expect(stepPeriod({ kind: 'lastMonth' }, 1, NOW)).toEqual({ kind: 'month' })
    // Enero → diciembre del año pasado
    expect(stepPeriod({ kind: 'month' }, -1, new Date(2027, 0, 31, 12))).toEqual({
      kind: 'picked',
      unit: 'month',
      date: '2026-12-01'
    })
    expect(stepPeriod({ kind: 'all' }, -1, NOW)).toBeNull()
  })

  it('también por año', () => {
    const last = stepPeriod({ kind: 'year' }, -1, NOW)
    expect(last).toEqual({ kind: 'picked', unit: 'year', date: '2025-01-01' })
    expect(days(last as Period)).toEqual(['2025-01-01', '2026-01-01'])
    expect(periodName(last as Period, NOW)).toBe('Año 2025')
    expect(stepPeriod(last as Period, 1, NOW)).toEqual({ kind: 'year' })
    expect(stepPeriod({ kind: 'year' }, 1, NOW)).toBeNull()
  })

  it('una semana entre dos meses resalta los dos en la gráfica', () => {
    const r = periodRange(pickPeriod('week', new Date(2026, 11, 2), NOW), NOW)
    expect([...monthsInRange(['2026-10', '2026-11', '2026-12'], r)]).toEqual(['2026-11', '2026-12'])
  })
})
