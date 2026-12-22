import { describe, expect, it } from 'vitest'
import { renderTemplate, DEFAULT_SETTINGS } from '../src/services/settings'
import { normalizeText } from '../src/lib/text'

describe('plantillas de mensajes', () => {
  it('llena los datos y quita las líneas sin dato', () => {
    const msg = renderTemplate(DEFAULT_SETTINGS.templateReady, {
      aparato: 'TV LG',
      falla: 'No enciende',
      trabajo: '',
      costo: '$850.00',
      horario: 'Lunes a sábado'
    })
    expect(msg).toContain('Tu TV LG con falla: "No enciende"')
    expect(msg).toContain('Costo: $850.00')
    expect(msg).not.toContain('Trabajo realizado')
  })
})

describe('texto normalizado', () => {
  it('quita acentos, mayúsculas y espacios de más', () => {
    expect(normalizeText('  Televisión   SAMSUNG ')).toBe('television samsung')
  })
})
