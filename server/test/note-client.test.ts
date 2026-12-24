import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

/** De quién es la nota nueva: cliente registrado, uno nuevo o el teléfono de otra persona. */

// Teléfonos imposibles (000…): nunca se manda nada real
const MARIA = '0000005001'
const JUAN = '0000005002'

interface ClientRes {
  id: string
  name: string
  phone: string
  otherNames: string | null
  phones: { phone: string; phoneCountry: string }[]
  serviceNotes: { contactPhone: string }[]
}
interface NoteRes {
  id: string
  clientId: string
  clientName: string | null
  contactPhone: string
  contactCountry: string
  client: ClientRes
  error?: string
}

let t: TestServer
let maria: ClientRes
let juan: ClientRes

const items = [{ deviceType: 'Laptop', brand: 'HP', defect: 'No enciende' }]
const post = (body: object): Promise<{ status: number; data: NoteRes }> =>
  t.req<NoteRes>('POST', '/api/service-notes', { items, sendWhatsApp: false, ...body })
const record = async (id: string): Promise<ClientRes> =>
  (await t.req<ClientRes>('GET', `/api/clients/${id}`)).data
const find = async (q: string): Promise<string[]> =>
  (
    await t.req<{ clients: ClientRes[] }>('GET', `/api/clients/search?q=${encodeURIComponent(q)}`)
  ).data.clients.map((c) => c.name)

beforeAll(async () => {
  t = await startTestServer()
  maria = (await t.req<ClientRes>('POST', '/api/clients', { name: 'María Ruiz', phone: MARIA }))
    .data
  juan = (await t.req<ClientRes>('POST', '/api/clients', { name: 'Juan Vega', phone: JUAN })).data
})
afterAll(() => t.close())

describe('cliente nuevo', () => {
  it('se registra junto con la nota', async () => {
    const r = await post({
      newClient: { name: ' Rosa Gil ', phone: '000 000 5003', phoneCountry: 'us' }
    })
    expect(r.status).toBe(201)
    expect(r.data.client).toMatchObject({ name: 'Rosa Gil', phone: '0000005003' })
    expect(r.data).toMatchObject({
      clientName: null,
      contactPhone: '0000005003',
      contactCountry: 'us'
    })
    expect(await find('gil rosa')).toEqual(['Rosa Gil'])
  })

  it('si la nota no se puede guardar, tampoco queda registrado', async () => {
    const bad = await post({
      newClient: { name: 'A medias', phone: '0000005004' },
      items: [{ deviceType: 'Laptop', brand: 'HP', defect: '' }]
    })
    expect(bad.status).toBe(400)
    const noTech = await post({
      newClient: { name: 'A medias', phone: '0000005004' },
      receivedById: 'no-existe'
    })
    expect(noTech.status).toBe(400)
    expect(await find('medias')).toEqual([])
  })

  it('dice qué falta', async () => {
    expect((await post({})).data.error).toBe('Falta el cliente')
    expect((await post({ newClient: { name: '', phone: MARIA } })).data.error).toBe(
      'Falta el nombre del cliente'
    )
    expect((await post({ newClient: { name: 'X', phone: '123' } })).data.error).toContain(
      '10 dígitos'
    )
  })
})

describe('el teléfono ya es de otro cliente', () => {
  it('sin avisar no se guarda: dice de quién es', async () => {
    const r = await t.req<{ error: string; client: { id: string } }>('POST', '/api/service-notes', {
      newClient: { name: 'Pedro Ruiz', phone: MARIA },
      items,
      sendWhatsApp: false
    })
    expect(r.status).toBe(409)
    expect(r.data.error).toContain('María Ruiz')
    expect(r.data.client.id).toBe(maria.id)
    expect(await find('pedro')).toEqual([])
  })

  it('la nota queda a nombre de quien vino, en la ficha del dueño del número', async () => {
    const r = await post({
      clientId: maria.id,
      clientName: 'Pedro Ruiz',
      contactPhone: MARIA,
      sendWhatsApp: true
    })
    expect(r.status).toBe(201)
    expect(r.data).toMatchObject({
      clientId: maria.id,
      clientName: 'Pedro Ruiz',
      contactPhone: MARIA
    })

    // El WhatsApp saluda a Pedro, no a María
    await new Promise((res) => setTimeout(res, 300))
    const [msg] = await t.sql<{ to: string; message: string }>(
      'SELECT "to", message FROM whatsapp_messages WHERE service_note_id = ?',
      r.data.id
    )
    expect(msg.to).toBe(MARIA)
    expect(msg.message).toContain('Pedro Ruiz')
    expect(msg.message).not.toContain('María')

    // Se encuentra por cualquiera de los dos nombres
    expect((await record(maria.id)).otherNames).toBe('Pedro Ruiz')
    expect(await find('pedro')).toEqual(['María Ruiz'])
    const notes = await t.req<{ notes: { id: string }[] }>(
      'GET',
      '/api/service-notes?q=ruiz%20pedro'
    )
    expect(notes.data.notes.map((n) => n.id)).toEqual([r.data.id])
  })

  it('el mismo nombre no se repite en la ficha, ni cuenta como otro el de ella', async () => {
    await post({ clientId: maria.id, clientName: 'PEDRO  ruiz' })
    expect((await record(maria.id)).otherNames).toBe('Pedro Ruiz')
    const same = await post({ clientId: maria.id, clientName: 'maria ruiz' })
    expect(same.data.clientName).toBeNull()
  })

  it('en la Papelera la nota también dice el nombre de quien vino', async () => {
    const n = await post({ clientId: maria.id, clientName: 'Pedro Ruiz' })
    await t.req('DELETE', `/api/service-notes/${n.data.id}`)
    const trash = await t.req<{ notes: { id: string; clientName: string }[] }>('GET', '/api/trash')
    expect(trash.data.notes.find((x) => x.id === n.data.id)?.clientName).toBe('Pedro Ruiz')
    await t.req('POST', `/api/trash/note/${n.data.id}/restore`)
    const [last] = await t.sql<{ summary: string }>(
      'SELECT summary FROM audit_log WHERE entity_id = ? ORDER BY created_at DESC LIMIT 1',
      n.data.id
    )
    expect(last.summary).toContain('Pedro Ruiz')
  })
})

describe('cambiar el número de un cliente registrado', () => {
  it('uno nuevo se guarda junto con el que ya tenía y se propone la próxima vez', async () => {
    const r = await post({ clientId: juan.id, contactPhone: '0000005012', contactCountry: 'us' })
    expect(r.data).toMatchObject({ contactPhone: '0000005012', contactCountry: 'us' })
    const after = await record(juan.id)
    expect(after.phone).toBe(JUAN)
    expect(after.phones.map((p) => p.phone)).toEqual(['0000005012'])
    expect(after.serviceNotes.map((n) => n.contactPhone)).toEqual(['0000005012'])
  })

  it('el de otro cliente se usa solo en esa nota, y solo si ya se avisó', async () => {
    const no = await post({ clientId: juan.id, contactPhone: MARIA })
    expect(no.status).toBe(409)
    expect(no.data.error).toContain('María Ruiz')

    const yes = await post({ clientId: juan.id, contactPhone: MARIA, contactShared: true })
    expect(yes.status).toBe(201)
    expect(yes.data).toMatchObject({ clientId: juan.id, contactPhone: MARIA, contactCountry: 'mx' })
    expect((await record(juan.id)).phones.map((p) => p.phone)).toEqual(['0000005012'])
    expect(await find(MARIA)).toEqual(['María Ruiz'])
  })

  it('igual al cambiarlo en una nota ya hecha', async () => {
    const note = (await post({ clientId: maria.id })).data
    const put = (body: object): Promise<{ status: number; data: NoteRes }> =>
      t.req<NoteRes>('PUT', `/api/service-notes/${note.id}/contact`, body)
    expect((await put({ contactPhone: JUAN })).status).toBe(409)
    const shared = await put({ contactPhone: JUAN, contactShared: true })
    expect(shared.data.contactPhone).toBe(JUAN)
    // El número extra de otro cliente conserva su país
    const us = await put({ contactPhone: '0000005012', contactShared: true })
    expect(us.data).toMatchObject({ contactPhone: '0000005012', contactCountry: 'us' })
    expect((await record(maria.id)).phones).toEqual([])
  })
})

describe('el teléfono es de un cliente que está en la Papelera', () => {
  const client = async (name: string, phone: string): Promise<ClientRes> =>
    (await t.req<ClientRes>('POST', '/api/clients', { name, phone })).data

  it('no estorba: su ficha se usa con el nombre nuevo y sus notas borradas conservan el suyo', async () => {
    const old = await client('Prueba Borrada', '0000005020')
    const oldNote = (await post({ clientId: old.id })).data
    await t.req('DELETE', `/api/service-notes/${oldNote.id}`)
    expect((await t.req('DELETE', `/api/clients/${old.id}`)).status).toBe(200)

    const r = await post({ newClient: { name: 'Elena Paz', phone: '0000005020' } })
    expect(r.status).toBe(201)
    expect(r.data).toMatchObject({ clientId: old.id, clientName: null })
    expect(r.data.client.name).toBe('Elena Paz')
    expect(await find('elena')).toEqual(['Elena Paz'])

    await t.req('POST', `/api/trash/note/${oldNote.id}/restore`)
    const restored = await t.req<NoteRes>('GET', `/api/service-notes/${oldNote.id}`)
    expect(restored.data.clientName).toBe('Prueba Borrada')
  })

  it('si es la misma persona, se recupera tal cual', async () => {
    const old = await client('Óscar Gil', '0000005021')
    await t.req('DELETE', `/api/clients/${old.id}`)
    const r = await post({ newClient: { name: 'oscar gil', phone: '0000005021' } })
    expect(r.data.clientId).toBe(old.id)
    expect(await record(old.id)).toMatchObject({ name: 'Óscar Gil', otherNames: null })
  })

  it('si era uno de sus otros números, queda libre para el nuevo', async () => {
    const old = await client('Dos Números', '0000005022')
    await t.req('POST', `/api/clients/${old.id}/phones`, { phone: '0000005023' })
    await t.req('DELETE', `/api/clients/${old.id}`)
    const r = await post({ newClient: { name: 'Tere Luna', phone: '0000005023' } })
    expect(r.status).toBe(201)
    expect(r.data.clientId).not.toBe(old.id)
    expect(r.data.client.phone).toBe('0000005023')
  })

  it('un cliente registrado puede dar ese número: se usa en su nota', async () => {
    const old = await client('Se Fue', '0000005024')
    await t.req('DELETE', `/api/clients/${old.id}`)
    const r = await post({ clientId: juan.id, contactPhone: '0000005024' })
    expect(r.status).toBe(201)
    expect(r.data).toMatchObject({ clientId: juan.id, contactPhone: '0000005024' })
  })
})

describe('fichas a medias del programa anterior', () => {
  it('sin nombre: el que se escribe en la nota pasa a ser el de su ficha', async () => {
    const old = (
      await t.req<ClientRes>('POST', '/api/clients', { name: 'Sin nombre', phone: '0000005030' })
    ).data
    const r = await post({ clientId: old.id, clientName: 'Sofía Lara' })
    expect(r.data.clientName).toBeNull()
    expect(r.data.client.name).toBe('Sofía Lara')
    expect(await find('sofia')).toEqual(['Sofía Lara'])
  })

  it('con el teléfono incompleto: el completo queda como principal', async () => {
    const old = (
      await t.req<ClientRes>('POST', '/api/clients', { name: 'Iván Cruz', phone: '0000005031' })
    ).data
    await t.exec("UPDATE clients SET phone = '0005031' WHERE id = ?", old.id)
    const r = await post({ clientId: old.id, contactPhone: '0000005031' })
    expect(r.data.contactPhone).toBe('0000005031')
    const after = await record(old.id)
    expect(after.phone).toBe('0000005031')
    expect(after.phones.map((p) => p.phone)).toEqual(['0005031'])
  })
})
