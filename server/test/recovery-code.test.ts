import { describe, expect, it } from 'vitest'
import { generateRecoveryCode, normalizeRecoveryCode } from '../src/lib/secret-hash'

describe('código de recuperación', () => {
  it('son 4 grupos de 5 sin letras confusas', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateRecoveryCode()
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/)
      expect(normalizeRecoveryCode(code)).toBe(code.replace(/-/g, ''))
    }
  })

  it('perdona minúsculas, espacios y O/I/L en lugar de 0/1', () => {
    expect(normalizeRecoveryCode('abcde fghjk mnpqr st0o1')).toBe('ABCDEFGHJKMNPQRST001')
    expect(normalizeRecoveryCode('ABCDE-FGHJK-MNPQR-STVWI')).toBe('ABCDEFGHJKMNPQRSTVW1')
    expect(normalizeRecoveryCode('ABCDE-FGHJK-MNPQR-STVWU')).toBeNull()
    expect(normalizeRecoveryCode('corto')).toBeNull()
  })
})
