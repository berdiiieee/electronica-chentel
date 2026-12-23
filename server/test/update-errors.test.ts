import { describe, expect, it } from 'vitest'
import { describeUpdateError } from '../../src/main/update-errors'

describe('describeUpdateError: por qué no se actualizó, en palabras del taller', () => {
  it('sin internet', () => {
    const r = describeUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED'))
    expect(r.message).toMatch(/no tiene internet/)
    expect(r.detail).toBe('net::ERR_INTERNET_DISCONNECTED')
  })

  it('el código del error también cuenta (ENOTFOUND)', () => {
    const e = Object.assign(new Error('getaddrinfo github.com'), { code: 'ENOTFOUND' })
    expect(describeUpdateError(e).message).toMatch(/no tiene internet/)
    expect(describeUpdateError(e).detail).toBe('ENOTFOUND getaddrinfo github.com')
  })

  it('certificado: hora de la PC o antivirus', () => {
    expect(describeUpdateError(new Error('net::ERR_CERT_DATE_INVALID')).message).toMatch(
      /fecha y la hora/
    )
  })

  it('bajada incompleta', () => {
    expect(describeUpdateError(new Error('sha512 checksum mismatch, expected x')).message).toMatch(
      /incompleta/
    )
  })

  it('GitHub no contestó bien', () => {
    expect(
      describeUpdateError(new Error('HttpError: 404 Not Found "method: GET url: …"')).message
    ).toMatch(/lista de versiones/)
  })

  it('el instalador no abrió', () => {
    expect(describeUpdateError(new Error('spawn elevate.exe ENOENT')).message).toMatch(
      /abrir el instalador/
    )
  })

  it('un error desconocido no culpa al internet y sí guarda el detalle', () => {
    const r = describeUpdateError(new Error('algo raro\n  con\n  renglones'))
    expect(r.message).not.toMatch(/internet/)
    expect(r.message).toMatch(/a mano/)
    expect(r.detail).toBe('algo raro con renglones')
  })

  it('corta el detalle largo (a veces trae la página de GitHub)', () => {
    expect(describeUpdateError(new Error('x'.repeat(5000))).detail).toHaveLength(200)
  })
})
