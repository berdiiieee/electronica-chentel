import { describe, expect, it } from 'vitest'
import { renderTemplate, DEFAULT_SETTINGS } from '../src/services/settings'
import { normalizeText } from '../src/lib/text'

describe('plantillas de mensajes', () => {
  it('llena los datos y quita las líneas sin dato', () => {
    const msg = renderTemplate(DEFAULT_SETTINGS.templateReady, {
      folio: 'ID-1024',
      listos: 'APARATO: TV LG\nFALLA: No enciende\nCOSTO: $850.00',
      total: null,
      horario: 'Lunes a sábado'
    })
    expect(msg).toContain('ID: ID-1024')
    expect(msg).toContain('APARATO: TV LG\nFALLA: No enciende\nCOSTO: $850.00')
    expect(msg).not.toContain('TOTAL')
    expect(msg).toContain('Horario: Lunes a sábado.')
  })
})

describe('texto normalizado', () => {
  it('quita acentos, mayúsculas y espacios de más', () => {
    expect(normalizeText('  Televisión   SAMSUNG ')).toBe('television samsung')
  })
})
