import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

// Instalación de antes (sin respaldos): se activan en Configuración con la etiqueta que ya tienen
const CODE = 'CHENT-AAAAA-BBBBB-CCCCC'

describe('activar respaldos después de la configuración inicial', () => {
  let t: TestServer

  beforeAll(async () => {
    t = await startTestServer()
    await t.req('POST', '/api/setup/init', {
      businessName: 'Taller',
      pin: '1234',
      firstFolio: 1,
      recoveryCode: CODE
    })
  })
  afterAll(async () => {
    await t?.close()
  })

  it('sin respaldos, el estado lo dice y no hay llave', async () => {
    const s = await t.req<{ configured: boolean; stale: boolean }>('GET', '/api/backup/status')
    expect(s.data.configured).toBe(false)
    expect(t.backupKeys).toHaveLength(0)
  })

  it('pide el PIN', async () => {
    await t.req('POST', '/api/admin/lock')
    const r = await t.req<{ code: string }>('POST', '/api/backup/setup', {
      password: 'contraseña-segura',
      recoveryCode: CODE
    })
    expect(r.data.code).toBe('ADMIN_REQUIRED')
  })

  it('un código que no es el de la etiqueta se rechaza sin guardar nada', async () => {
    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    const r = await t.req<{ error: string }>('POST', '/api/backup/setup', {
      password: 'contraseña-segura',
      recoveryCode: 'CHENT-AAAAA-BBBBB-CCCCD'
    })
    expect(r.status).toBe(400)
    expect(r.data.error).toContain('no coincide')
    expect(
      (await t.req<{ configured: boolean }>('GET', '/api/backup/status')).data.configured
    ).toBe(false)
  })

  it('con el código correcto (aunque tenga espacios u O en vez de 0) se activa y respalda', async () => {
    const r = await t.req<{ firstBackup: { ok: boolean } }>('POST', '/api/backup/setup', {
      password: 'contraseña-segura',
      recoveryCode: 'chent aaaaa bbbbb ccccc'
    })
    expect(r.status).toBe(201)
    expect(r.data.firstBackup.ok).toBe(true)
    expect(t.backupKeys).toHaveLength(1)
  })
})
