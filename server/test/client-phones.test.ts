import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

// Teléfonos imposibles (000…): nunca se manda nada real
interface ClientRes {
  id: string
  name: string
  phone: string
  phones: { id: string; phone: string; phoneCountry: string }[]
}

describe('varios teléfonos por cliente', () => {
  let t: TestServer
  let ana: ClientRes

  beforeAll(async () => {
    t = await startTestServer()
    const r = await t.req<ClientRes>('POST', '/api/clients', {
      name: 'Ana Prueba',
      phone: '0000003001'
    })
    ana = r.data
  })
  afterAll(() => t.close())

  it('agrega otro número y se encuentra por él', async () => {
    const r = await t.req<ClientRes>('POST', `/api/clients/${ana.id}/phones`, {
      phone: '0000003002'
    })
    expect(r.status).toBe(201)
    expect(r.data.phones.map((p) => p.phone)).toEqual(['0000003002'])
    const found = await t.req<ClientRes[]>('GET', '/api/clients?q=3002')
    expect(found.data.map((c) => c.name)).toEqual(['Ana Prueba'])
    const again = await t.req('POST', `/api/clients/${ana.id}/phones`, { phone: '0000003002' })
    expect(again.status).toBe(409)
  })

  it('un número es de un solo cliente', async () => {
    const r = await t.req<{ error: string }>('POST', '/api/clients', {
      name: 'Otro',
      phone: '0000003002'
    })
    expect(r.status).toBe(409)
    expect(r.data.error).toContain('Ana Prueba')
    const beto = await t.req<ClientRes>('POST', '/api/clients', {
      name: 'Beto Prueba',
      phone: '0000003009'
    })
    const taken = await t.req('POST', `/api/clients/${beto.data.id}/phones`, {
      phone: '0000003001'
    })
    expect(taken.status).toBe(409)
  })

  it('la nota avisa al número elegido; uno nuevo se le agrega al cliente', async () => {
    const r = await t.req<{ id: string; contactPhone: string; ticketNumber: string }>(
      'POST',
      '/api/service-notes',
      {
        clientId: ana.id,
        items: [{ deviceType: 'tele', brand: 'LG', defect: 'No prende' }],
        contactPhone: '0000003003',
        sendWhatsApp: true
      }
    )
    expect(r.status).toBe(201)
    expect(r.data.contactPhone).toBe('0000003003')
    const client = await t.req<ClientRes>('GET', `/api/clients/${ana.id}`)
    expect(client.data.phones.map((p) => p.phone)).toEqual(['0000003002', '0000003003'])

    // El aviso de recibido va a ese número
    await new Promise((res) => setTimeout(res, 300))
    const [msg] = await t.sql<{ to: string }>(
      'SELECT "to" FROM whatsapp_messages WHERE service_note_id = ?',
      r.data.id
    )
    expect(msg.to).toBe('0000003003')

    // Se puede cambiar a otro de sus números; el de otro cliente no
    const changed = await t.req<{ contactPhone: string }>(
      'PUT',
      `/api/service-notes/${r.data.id}/contact`,
      { contactPhone: '0000003001' }
    )
    expect(changed.data.contactPhone).toBe('0000003001')
    const other = await t.req('PUT', `/api/service-notes/${r.data.id}/contact`, {
      contactPhone: '0000003009'
    })
    expect(other.status).toBe(409)

    // Se encuentra la nota por el número de aviso
    const list = await t.req<{ notes: { id: string }[] }>('GET', '/api/service-notes?q=0000003001')
    expect(list.data.notes.map((n) => n.id)).toContain(r.data.id)
  })

  it('hacer principal otro número no pierde el de antes', async () => {
    const before = await t.req<ClientRes>('GET', `/api/clients/${ana.id}`)
    const extra = before.data.phones.find((p) => p.phone === '0000003002')!
    const r = await t.req<ClientRes>('POST', `/api/clients/${ana.id}/phones/${extra.id}/main`)
    expect(r.data.phone).toBe('0000003002')
    expect(r.data.phones.map((p) => p.phone).sort()).toEqual(['0000003001', '0000003003'])

    // Quitar uno de los otros
    const gone = r.data.phones.find((p) => p.phone === '0000003003')!
    const after = await t.req<ClientRes>('DELETE', `/api/clients/${ana.id}/phones/${gone.id}`)
    expect(after.data.phones.map((p) => p.phone)).toEqual(['0000003001'])
  })

  it('cambiar el principal por uno de sus otros números los intercambia', async () => {
    const r = await t.req<ClientRes>('PUT', `/api/clients/${ana.id}`, { phone: '0000003001' })
    expect(r.status).toBe(200)
    expect(r.data.phone).toBe('0000003001')
    expect(r.data.phones.map((p) => p.phone)).toEqual(['0000003002'])
  })
})
