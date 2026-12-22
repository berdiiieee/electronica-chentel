import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

type Note = { id: string; ticketNumber: string; status: string }
type Client = { id: string; name: string; phone: string }

let t: TestServer
let client: Client

async function newNote(overrides: Record<string, unknown> = {}): Promise<Note> {
  const r = await t.req<Note>('POST', '/api/service-notes', {
    clientId: client.id,
    deviceType: 'tele',
    brand: 'LG',
    defect: 'No enciende',
    sendWhatsApp: false,
    ...overrides
  })
  expect(r.status).toBe(201)
  return r.data
}

beforeAll(async () => {
  t = await startTestServer()
  const r = await t.req<Client>('POST', '/api/clients', {
    name: 'Ramón Pérez',
    phone: '000 000 2001'
  })
  expect(r.status).toBe(201)
  client = r.data
})
afterAll(async () => {
  await t?.close()
})

describe('seguridad', () => {
  it('sin llave responde 401 (y health sí responde)', async () => {
    expect((await t.req('GET', '/api/service-notes', undefined, null)).status).toBe(401)
    expect((await t.req('GET', '/api/service-notes', undefined, 'llave-falsa')).status).toBe(401)
    expect((await t.req('GET', '/api/health', undefined, null)).status).toBe(200)
  })
})

describe('clientes', () => {
  it('el teléfono no se puede repetir, ni al crear ni al editar', async () => {
    const dup = await t.req<{ error: string }>('POST', '/api/clients', {
      name: 'Otro',
      phone: '0000002001'
    })
    expect(dup.status).toBe(409)
    expect(dup.data.error).toContain('Ramón Pérez')

    const other = await t.req<Client>('POST', '/api/clients', { name: 'Ana', phone: '0000002002' })
    const edit = await t.req('PUT', `/api/clients/${other.data.id}`, { phone: '0000002001' })
    expect(edit.status).toBe(409)
  })

  it('busca sin importar acentos ni mayúsculas', async () => {
    const r = await t.req<Client[]>('GET', '/api/clients?q=RAMON')
    expect(r.data.map((c) => c.name)).toContain('Ramón Pérez')
  })
})

describe('folio', () => {
  it('sigue en orden después de ID-9999 y nunca se repite aunque se borre', async () => {
    await t.exec("UPDATE counters SET value = 9998 WHERE name = 'ticket'")

    const a = await newNote()
    const b = await newNote()
    const c = await newNote()
    expect([a.ticketNumber, b.ticketNumber, c.ticketNumber]).toEqual([
      'ID-9999',
      'ID-10000',
      'ID-10001'
    ])

    expect((await t.req('DELETE', `/api/service-notes/${c.id}`)).status).toBe(200)
    const d = await newNote()
    expect(d.ticketNumber).toBe('ID-10002')

    const list = await t.req<Note[]>('GET', '/api/service-notes?sortBy=ticketNumber&sortOrder=desc')
    expect(list.data.slice(0, 3).map((n) => n.ticketNumber)).toEqual([
      'ID-10002',
      'ID-10000',
      'ID-9999'
    ])
  })

  it('resuelve sinónimos del aparato ("tele" → TV / Television)', async () => {
    const n = await newNote({ deviceType: 'TELE' })
    const full = await t.req<{ deviceType: string }>('GET', `/api/service-notes/${n.id}`)
    expect(full.data.deviceType).toBe('TV / Television')
  })
})

describe('papelera', () => {
  it('lo borrado no aparece en la lista y se puede recuperar', async () => {
    const n = await newNote({ brand: 'Papelera' })
    await t.req('DELETE', `/api/service-notes/${n.id}`)

    const list = await t.req<Note[]>('GET', '/api/service-notes')
    expect(list.data.find((x) => x.id === n.id)).toBeUndefined()
    expect((await t.req('GET', `/api/service-notes/${n.id}`)).status).toBe(404)

    const trash = await t.req<{ notes: { id: string; deletedBy: string }[] }>('GET', '/api/trash')
    const item = trash.data.notes.find((x) => x.id === n.id)
    expect(item?.deletedBy).toBe('PC-PRUEBA')

    expect((await t.req('POST', `/api/trash/note/${n.id}/restore`)).status).toBe(200)
    expect((await t.req('GET', `/api/service-notes/${n.id}`)).status).toBe(200)
  })
})

describe('entregar', () => {
  it('no se puede poner "Entregado" editando (hay que usar Entregar)', async () => {
    const n = await newNote()
    const r = await t.req('PUT', `/api/service-notes/${n.id}`, { status: 'delivered' })
    expect(r.status).toBe(400)
  })

  it('entrega con garantía, y no se puede entregar dos veces', async () => {
    const n = await newNote()
    const r = await t.req<{ status: string; warranty: { endDate: string } }>(
      'POST',
      `/api/service-notes/${n.id}/deliver`,
      {
        warrantyDays: 15,
        finalCost: '350.50',
        sendWhatsApp: false
      }
    )
    expect(r.status).toBe(200)
    const full = await t.req<{ status: string; finalCost: number; warranty: object }>(
      'GET',
      `/api/service-notes/${n.id}`
    )
    expect(full.data.status).toBe('delivered')
    expect(full.data.finalCost).toBe(350.5)
    expect(full.data.warranty).toBeTruthy()
    expect((await t.req('POST', `/api/service-notes/${n.id}/deliver`, {})).status).toBe(400)
  })

  it('si algo falla a la mitad, no queda nada a medias', async () => {
    const n = await newNote()
    // Falla simulada: la base rechaza marcar como entregado (después de crear la garantía)
    await t.exec(`CREATE TRIGGER falla_simulada BEFORE UPDATE OF status ON service_notes
             WHEN NEW.status = 'delivered' BEGIN SELECT RAISE(ABORT, 'falla simulada'); END`)
    const r = await t.req('POST', `/api/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
    await t.exec('DROP TRIGGER falla_simulada')

    expect(r.status).toBeGreaterThanOrEqual(400)
    const [w] = await t.sql<{ c: number | bigint }>(
      'SELECT COUNT(*) AS c FROM warranties WHERE service_note_id = ?',
      n.id
    )
    expect(Number(w.c)).toBe(0) // la garantía se deshizo junto con la entrega
    const full = await t.req<{ status: string }>('GET', `/api/service-notes/${n.id}`)
    expect(full.data.status).toBe('pending')
  })

  it('valida los datos con mensajes claros', async () => {
    const n = await newNote()
    const r = await t.req<{ error: string }>('POST', `/api/service-notes/${n.id}/deliver`, {
      warrantyDays: -3
    })
    expect(r.status).toBe(400)
    expect(r.data.error).toContain('negativos')
  })
})

describe('whatsapp', () => {
  it('sin WhatsApp conectado la nota se guarda y el aviso queda pendiente', async () => {
    const n = await newNote({ sendWhatsApp: true })
    // el aviso se encola justo después de responder
    await new Promise((r) => setTimeout(r, 300))
    const full = await t.req<{ whatsappMessages: { status: string; message: string }[] }>(
      'GET',
      `/api/service-notes/${n.id}`
    )
    expect(full.data.whatsappMessages).toHaveLength(1)
    expect(full.data.whatsappMessages[0].status).toBe('pending')
    expect(full.data.whatsappMessages[0].message).toContain(n.ticketNumber)
    expect(full.data.whatsappMessages[0].message).not.toContain('NOTAS:') // sin notas, la línea no se manda
  })
})
