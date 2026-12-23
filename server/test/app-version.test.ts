import { describe, expect, it } from 'vitest'
import { compareVersions, versionGap } from '../src/lib/app-version'

describe('versiones entre las dos PCs', () => {
  it('compara números, no texto', () => {
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0)
    expect(compareVersions('1.9.0', '1.10.0')).toBe(-1)
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1)
    expect(compareVersions('v1.1.0', '1.1.0')).toBe(0)
    expect(compareVersions('1.2.0-beta.1', '1.2.0')).toBe(-1)
    expect(compareVersions('1.2.0', '1.2.0-beta.1')).toBe(1)
    expect(compareVersions('anterior', '1.0.0')).toBeNull()
  })

  it('dice cuál PC se actualiza', () => {
    const s = '20261222230000_note_items'
    // La secundaria quedó atrás: se actualiza esta PC
    expect(versionGap({ version: '1.0.0', schema: s }, { version: '1.1.0', schema: s })).toBe(
      'behind'
    )
    // La secundaria va adelante: hay que actualizar la principal
    expect(versionGap({ version: '1.2.0', schema: s }, { version: '1.1.0', schema: s })).toBe(
      'ahead'
    )
    // Principal muy vieja, sin versión en /health
    expect(
      versionGap({ version: '1.0.0', schema: s }, { version: 'anterior', schema: 'anterior' })
    ).toBe('ahead')
    // Misma versión, otro esquema (versiones de desarrollo): decide la migración más nueva
    expect(
      versionGap(
        { version: '1.0.0', schema: s },
        { version: '1.0.0', schema: '20270105120000_otra' }
      )
    ).toBe('behind')
    expect(versionGap({ version: 'rara', schema: s }, { version: '1.0.0', schema: s })).toBe(
      'unknown'
    )
  })
})
