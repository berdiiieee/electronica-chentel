import https from 'https'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { generate } from 'selfsigned'
import { startTestServer, type TestServer } from './helpers'
import { pairingProof } from '../src/services/pairing'
import type { LanHandle } from '../src/lan'

let t: TestServer
let lan: LanHandle
let cert: string

const RECOVERY = 'CHENT-AAAAA-BBBBB-CCCCC'

/** Petición al canal de red (HTTPS con el certificado propio fijado). */
function lanReq<T = unknown>(
  method: string,
  url: string,
  body?: unknown,
  token?: string
): Promise<{ status: number; data: T }> {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined
    const req = https.request(
      {
        host: '127.0.0.1',
        port: lan.port,
        path: url,
        method,
        ca: cert,
        checkServerIdentity: () => undefined,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Type': 'application/json' } : {})
        }
      },
      (res) => {
        let text = ''
        res.on('data', (d) => (text += d))
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, data: text ? JSON.parse(text) : null })
        )
      }
    )
    req.on('error', reject)
    req.end(payload)
  })
}

async function unlock(pin = '1234'): Promise<void> {
  const r = await t.req('POST', '/api/admin/unlock', { pin })
  expect(r.status).toBe(200)
}

async function pair(name: string): Promise<string> {
  await unlock()
  const code = (await t.req<{ code: string }>('POST', '/api/devices/pairing-code')).data.code
  const r = await lanReq<{ token: string; fingerprint: string }>('POST', '/api/pair', {
    deviceName: name,
    proof: pairingProof(code, lan.fingerprint)
  })
  expect(r.status).toBe(201)
  expect(r.data.fingerprint).toBe(lan.fingerprint)
  return r.data.token
}

beforeAll(async () => {
  t = await startTestServer()
  // Mismas extensiones que src/main/tls.ts (CERT_OPTIONS)
  const pems = await generate([{ name: 'commonName', value: 'Chentel prueba' }], {
    keyType: 'ec',
    curve: 'P-256',
    extensions: [
      { name: 'basicConstraints', cA: true, critical: true },
      { name: 'keyUsage', digitalSignature: true, keyCertSign: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true }
    ]
  })
  cert = pems.cert
  const { startLan } = await import('../src/lan')
  lan = await startLan({ cert: pems.cert, key: pems.private, port: 0, discoveryPort: 0 })
})
afterAll(async () => {
  await lan?.close()
  await t?.close()
})

describe('configuración inicial', () => {
  it('antes de configurar no hay PIN y no se puede desbloquear', async () => {
    expect((await t.req('GET', '/api/setup/status')).data).toMatchObject({ setupDone: false })
    expect((await t.req('POST', '/api/admin/unlock', { pin: '1234' })).status).toBe(409)
  })

  it('valida el PIN de 4 números y el código', async () => {
    const base = { businessName: 'Taller', firstFolio: 500, recoveryCode: RECOVERY }
    expect((await t.req('POST', '/api/setup/init', { ...base, pin: '12345' })).status).toBe(400)
    expect(
      (await t.req('POST', '/api/setup/init', { ...base, pin: '1234', recoveryCode: 'ABC' })).status
    ).toBe(400)
  })

  it('guarda todo una sola vez y fija el primer folio', async () => {
    const r = await t.req('POST', '/api/setup/init', {
      businessName: 'Electrónica Prueba',
      pin: '1234',
      firstFolio: 500,
      recoveryCode: RECOVERY
    })
    expect(r.status).toBe(201)
    const again = await t.req('POST', '/api/setup/init', {
      businessName: 'Otro',
      pin: '9999',
      firstFolio: 1,
      recoveryCode: RECOVERY
    })
    expect(again.status).toBe(409)

    const [counter] = await t.sql<{ value: number }>(
      `SELECT value FROM counters WHERE name = 'ticket'`
    )
    expect(Number(counter.value)).toBe(499)
    const settings = await t.req<{ businessName: string }>('GET', '/api/settings')
    expect(settings.data.businessName).toBe('Electrónica Prueba')
    // El PIN nunca se guarda en claro
    const rows = await t.sql<{ value: string }>(
      `SELECT value FROM settings WHERE key = 'internal.adminPin'`
    )
    expect(rows[0].value).not.toContain('1234')
  })

  it('no existe en el canal de red', async () => {
    const token = await pair('PC-config')
    expect((await lanReq('POST', '/api/setup/init', {}, token)).status).toBe(404)
  })
})

describe('PIN del encargado', () => {
  it('una ruta de sistema sin permiso responde ADMIN_REQUIRED', async () => {
    await t.req('POST', '/api/admin/lock')
    const r = await t.req<{ code: string }>('POST', '/api/trash/empty')
    expect(r.status).toBe(403)
    expect(r.data.code).toBe('ADMIN_REQUIRED')
  })

  it('PIN equivocado dice los intentos que quedan y bloquea al quinto', async () => {
    const wrong = await t.req<{ code: string; attemptsLeft: number }>('POST', '/api/admin/unlock', {
      pin: '0000'
    })
    expect(wrong.status).toBe(403)
    expect(wrong.data).toMatchObject({ code: 'PIN_WRONG', attemptsLeft: 4 })
    for (let i = 0; i < 3; i++) await t.req('POST', '/api/admin/unlock', { pin: '0000' })
    const locked = await t.req<{ code: string }>('POST', '/api/admin/unlock', { pin: '0000' })
    expect(locked.status).toBe(429)
    expect(locked.data.code).toBe('PIN_LOCKED')
    // Bloqueado, ni el PIN correcto entra
    expect((await t.req('POST', '/api/admin/unlock', { pin: '1234' })).status).toBe(429)

    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 5 * 60_000 + 1000)
    expect((await t.req('POST', '/api/admin/unlock', { pin: '1234' })).status).toBe(200)
    vi.useRealTimers()
  })

  it('el permiso vence a los 5 minutos', async () => {
    await unlock()
    expect((await t.req('POST', '/api/admin/check')).status).toBe(200)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 5 * 60_000 + 1000)
    expect((await t.req('POST', '/api/admin/check')).status).toBe(403)
    vi.useRealTimers()
  })

  it('el permiso es por PC: desbloquear en la principal no sirve en la otra', async () => {
    const token = await pair('PC-permiso')
    await unlock()
    const r = await lanReq<{ code: string }>('POST', '/api/admin/check', undefined, token)
    expect(r.status).toBe(403)
    expect(r.data.code).toBe('ADMIN_REQUIRED')
  })

  it('con el código de recuperación se pone un PIN nuevo', async () => {
    await t.req('POST', '/api/admin/lock')
    const bad = await t.req('POST', '/api/admin/recover', {
      recoveryCode: 'ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ',
      pin: '4321'
    })
    expect(bad.status).toBe(403)
    // Se perdonan minúsculas y espacios
    const ok = await t.req('POST', '/api/admin/recover', {
      recoveryCode: 'chent aaaaa bbbbb ccccc',
      pin: '4321'
    })
    expect(ok.status).toBe(200)
    expect((await t.req('POST', '/api/admin/check')).status).toBe(200)
    await t.req('POST', '/api/admin/lock')
    expect((await t.req('POST', '/api/admin/unlock', { pin: '1234' })).status).toBe(403)
    expect((await t.req('POST', '/api/admin/unlock', { pin: '4321' })).status).toBe(200)
    // Se deja como estaba para las demás pruebas
    expect((await t.req('POST', '/api/admin/change-pin', { pin: '1234' })).status).toBe(200)
  })
})

describe('llave de dispositivo (canal de red)', () => {
  it('sin llave o con llave falsa: 401; health sí responde', async () => {
    expect((await lanReq('GET', '/api/service-notes')).status).toBe(401)
    const fake = await lanReq<{ code: string }>('GET', '/api/service-notes', undefined, 'falsa')
    expect(fake.status).toBe(401)
    expect(fake.data.code).toBe('DEVICE_NOT_LINKED')
    expect((await lanReq('GET', '/api/health')).status).toBe(200)
  })

  it('con llave válida responde y el historial lleva el nombre de esa PC', async () => {
    const token = await pair('Mostrador')
    expect((await lanReq('GET', '/api/service-notes', undefined, token)).status).toBe(200)
    // Cambiar la configuración es del encargado: esa PC pone el PIN
    const denied = await lanReq<{ code: string }>(
      'PUT',
      '/api/settings',
      { businessHours: 'Lunes a sábado' },
      token
    )
    expect(denied.data.code).toBe('ADMIN_REQUIRED')
    expect((await lanReq('POST', '/api/admin/unlock', { pin: '1234' }, token)).status).toBe(200)
    await lanReq('PUT', '/api/settings', { businessHours: 'Lunes a sábado' }, token)
    const log = await t.req<Array<{ device: string; action: string }>>('GET', '/api/settings/audit')
    expect(log.data.find((e) => e.action === 'settings')?.device).toBe('Mostrador')
  })

  it('desenlazada: su llave deja de servir', async () => {
    const token = await pair('PC-desenlazar')
    const list = await t.req<{ devices: Array<{ id: string; name: string }> }>(
      'GET',
      '/api/devices'
    )
    const device = list.data.devices.find((d) => d.name === 'PC-desenlazar')!
    await unlock()
    expect((await t.req('DELETE', `/api/devices/${device.id}`)).status).toBe(200)
    expect((await lanReq('GET', '/api/service-notes', undefined, token)).status).toBe(401)
  })

  it('volver a enlazar con el mismo nombre invalida la llave vieja', async () => {
    const first = await pair('PC-repetida')
    const second = await pair('PC-repetida')
    expect((await lanReq('GET', '/api/clients', undefined, first)).status).toBe(401)
    expect((await lanReq('GET', '/api/clients', undefined, second)).status).toBe(200)
  })
})

describe('código de enlace', () => {
  it('sirve una sola vez', async () => {
    await unlock()
    const code = (await t.req<{ code: string }>('POST', '/api/devices/pairing-code')).data.code
    const proof = pairingProof(code, lan.fingerprint)
    expect((await lanReq('POST', '/api/pair', { deviceName: 'Una', proof })).status).toBe(201)
    expect((await lanReq('POST', '/api/pair', { deviceName: 'Dos', proof })).status).toBe(400)
  })

  it('una prueba hecha con otra huella (alguien en medio) se rechaza', async () => {
    await unlock()
    const code = (await t.req<{ code: string }>('POST', '/api/devices/pairing-code')).data.code
    const otherFingerprint = lan.fingerprint.replace(
      /^../,
      lan.fingerprint.startsWith('00') ? '11' : '00'
    )
    const r = await lanReq<{ code: string }>('POST', '/api/pair', {
      deviceName: 'Intruso',
      proof: pairingProof(code, otherFingerprint)
    })
    expect(r.status).toBe(400)
    expect(r.data.code).toBe('PAIRING_WRONG')
  })

  it('5 intentos equivocados lo invalidan', async () => {
    await unlock()
    const code = (await t.req<{ code: string }>('POST', '/api/devices/pairing-code')).data.code
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) {
      const r = await lanReq<{ code: string }>('POST', '/api/pair', {
        deviceName: 'X',
        proof: pairingProof(wrong, lan.fingerprint)
      })
      expect(r.data.code).toBe('PAIRING_WRONG')
    }
    const fifth = await lanReq<{ code: string }>('POST', '/api/pair', {
      deviceName: 'X',
      proof: pairingProof(wrong, lan.fingerprint)
    })
    expect(fifth.data.code).toBe('PAIRING_EXPIRED')
    // Ya ni el correcto sirve
    const late = await lanReq('POST', '/api/pair', {
      deviceName: 'X',
      proof: pairingProof(code, lan.fingerprint)
    })
    expect(late.status).toBe(400)
  })

  it('vence a los 10 minutos', async () => {
    await unlock()
    const code = (await t.req<{ code: string }>('POST', '/api/devices/pairing-code')).data.code
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1000)
    const r = await lanReq<{ code: string }>('POST', '/api/pair', {
      deviceName: 'Tarde',
      proof: pairingProof(code, lan.fingerprint)
    })
    vi.useRealTimers()
    expect(r.data.code).toBe('PAIRING_EXPIRED')
  })
})

describe('Papelera', () => {
  it('vaciar borra solo lo de más de 30 días', async () => {
    const mk = async (phone: string): Promise<string> =>
      (await t.req<{ id: string }>('POST', '/api/clients', { name: 'Borrar ' + phone, phone })).data
        .id
    const viejo = await mk('0000003001')
    const nuevo = await mk('0000003002')
    await t.req('DELETE', `/api/clients/${viejo}`)
    await t.req('DELETE', `/api/clients/${nuevo}`)
    await t.exec(
      `UPDATE clients SET deleted_at = ? WHERE id = ?`,
      new Date(Date.now() - 31 * 864e5),
      viejo
    )

    const trash = await t.req<{ purgeable: number }>('GET', '/api/trash')
    expect(trash.data.purgeable).toBe(1)
    await unlock()
    const r = await t.req<{ clients: number }>('POST', '/api/trash/empty')
    expect(r.status).toBe(200)
    expect(r.data.clients).toBe(1)
    const left = await t.sql<{ id: string }>(
      `SELECT id FROM clients WHERE id IN (?, ?)`,
      viejo,
      nuevo
    )
    expect(left.map((c) => c.id)).toEqual([nuevo])
  })
})

describe('avisos en vivo', () => {
  it('una escritura manda un aviso por /api/events', async () => {
    const token = await pair('PC-eventos')
    const got = new Promise<string[]>((resolve, reject) => {
      const req = https.request(
        {
          host: '127.0.0.1',
          port: lan.port,
          path: '/api/events',
          ca: cert,
          checkServerIdentity: () => undefined,
          headers: { Authorization: `Bearer ${token}` }
        },
        (res) => {
          let buf = ''
          res.on('data', (d) => {
            buf += d
            for (const block of buf.split('\n\n')) {
              const line = block.split('\n').find((l) => l.startsWith('data: '))
              if (!line) continue
              const ev = JSON.parse(line.slice(6))
              // Puede llegar antes el aviso de la prueba anterior (se juntan 300 ms): se espera
              // el que trae al cliente
              if (ev.type === 'changes' && ev.entities.includes('Client')) {
                req.destroy()
                resolve(ev.entities)
              }
            }
          })
        }
      )
      req.on('error', (e) => (e.message.includes('aborted') ? undefined : reject(e)))
      req.end()
    })
    await new Promise((r) => setTimeout(r, 100))
    await t.req('POST', '/api/clients', { name: 'Aviso', phone: '0000004001' })
    expect(await got).toContain('Client')
  })
})
