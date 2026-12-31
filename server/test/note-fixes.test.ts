import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

/** Etapa F: corregir el cliente de una nota, quitar y recuperar un aparato, y juntar fichas. */

interface Item {
  id: string
  letter: string
  brand: string
  finalCost: string | null
  partUses?: { id: string }[]
}
interface Client {
  id: string
  name: string
  phone: string | null
  otherNames: string | null
  notes: string | null
  noteCount: number
  phones: { phone: string }[]
}
interface Note {
  id: string
  ticketNumber: string
  lettered: boolean
  clientId: string
  clientName: string | null
  contactPhone: string | null
  receivedBy: { id: string; name: string } | null
  client: Client
  items: Item[]
  whatsappMessages: { status: string; to: string; message: string }[]
}
type Failure = { error: string }

let s: TestServer
let phone = 7_000
const nextPhone = (): string => `000000${++phone}`
beforeAll(async () => {
  s = await startTestServer()
})
afterAll(() => s.close())

async function newNote(name: string, count = 1, extra: object = {}): Promise<Note> {
  const { status, data } = await s.req<Note>('POST', '/api/service-notes', {
    newClient: { name, phone: nextPhone() },
    items: Array.from({ length: count }, () => ({
      deviceType: 'Laptop',
      brand: 'HP',
      defect: 'No prende'
    })),
    sendWhatsApp: false,
    ...extra
  })
  expect(status).toBe(201)
  return data
}
const url = (n: { id: string }): string => `/api/service-notes/${n.id}`
const load = async (n: { id: string }): Promise<Note> => (await s.req<Note>('GET', url(n))).data
const client = async (id: string): Promise<{ status: number; data: Client }> =>
  s.req<Client>('GET', `/api/clients/${id}`)
const correct = (
  n: Note,
  body: object
): Promise<{
  status: number
  data: { note: Note; leftEmpty: { name: string } | null } & Failure
}> => s.req('PUT', `${url(n)}/correct`, body)

describe('corregir el cliente de una nota', () => {
  it('pasa a otro cliente, y dice si la ficha de antes se quedó sin notas', async () => {
    const right = await newNote('Rosa Medina')
    const wrong = await newNote('Rosa Medrano', 1, { sendWhatsApp: true })
    const { status, data } = await correct(wrong, {
      clientId: right.client.id,
      contactPhone: right.client.phone
    })
    expect(status).toBe(200)
    expect(data.note).toMatchObject({
      clientId: right.client.id,
      clientName: null,
      contactPhone: right.client.phone
    })
    expect(data.leftEmpty).toMatchObject({ name: 'Rosa Medrano' })
    // El aviso que no ha salido va al número y al nombre correctos
    const [message] = (await load(wrong)).whatsappMessages
    expect(message).toMatchObject({ status: 'pending', to: right.client.phone })
    expect(message.message).not.toContain('Medrano')
  })

  it('a un cliente nuevo, y cambia quién recibió', async () => {
    await s.exec(
      `INSERT INTO technicians (id, name, name_key, updated_at) VALUES ('t1', 'Roberto', 'roberto', ${Date.now()})`
    )
    const n = await newNote('Uno')
    await s.req('POST', '/api/service-notes', {
      clientId: n.client.id,
      items: [{ brand: 'HP', defect: 'x' }],
      sendWhatsApp: false
    })
    const { data } = await correct(n, {
      newClient: { name: 'Dos', phone: nextPhone() },
      receivedById: 't1'
    })
    expect(data.note.client.name).toBe('Dos')
    expect(data.note.receivedBy?.name).toBe('Roberto')
    expect(data.leftEmpty).toBeNull()
  })

  it('el teléfono de otro cliente no se acepta sin avisar', async () => {
    const a = await newNote('Ana')
    const b = await newNote('Beto')
    const no = await correct(a, { newClient: { name: 'Carla', phone: b.client.phone } })
    expect(no.status).toBe(409)
    expect((await load(a)).client.name).toBe('Ana')
  })
})

describe('quitar un aparato', () => {
  it('los que quedan conservan su letra y se recupera con sus piezas', async () => {
    const n = await newNote('Con tres', 3)
    const [, b] = n.items
    await s.req('PUT', `${url(n)}/items/${b.id}`, { finalCost: 450, brand: 'Dell' })
    const part = await s.req<{ id: string }>('POST', '/api/parts', {
      name: 'Capacitor',
      quantity: 5,
      purchasePrice: 10
    })
    const use = await s.req('POST', '/api/parts/consume', {
      partIds: [part.data.id],
      quantity: 1,
      noteCode: `${n.ticketNumber}-B`
    })
    expect(use.status).toBeLessThan(300)
    expect((await load(n)).items[1].partUses).toHaveLength(1)

    for (const i of n.items.slice(1)) await s.req('DELETE', `${url(n)}/items/${i.id}`)
    const left = await load(n)
    expect(left).toMatchObject({ lettered: true, items: [{ letter: 'A' }] })
    const found = await s.req<{ notes: Note[] }>('GET', `/api/service-notes?q=${n.ticketNumber}-A`)
    expect(found.data.notes).toHaveLength(1)

    const trash = await s.req<{ items: { id: string; code: string }[] }>('GET', '/api/trash')
    expect(trash.data.items.map((i) => i.code).sort()).toEqual([
      `${n.ticketNumber}-B`,
      `${n.ticketNumber}-C`
    ])
    expect((await s.req('POST', `/api/trash/item/${b.id}/restore`)).status).toBe(200)
    const back = (await load(n)).items[1]
    expect(back).toMatchObject({ id: b.id, letter: 'B', brand: 'Dell' })
    expect(Number(back.finalCost)).toBe(450)
    expect(back.partUses).toHaveLength(1)
  })

  it('si su nota está en la Papelera, primero va la nota', async () => {
    const n = await newNote('Con dos', 2)
    await s.req('DELETE', `${url(n)}/items/${n.items[1].id}`)
    await s.req('DELETE', url(n))
    const no = await s.req<Failure>('POST', `/api/trash/item/${n.items[1].id}/restore`)
    expect(no.status).toBe(400)
    expect(no.data.error).toContain(`primero recupera ${n.ticketNumber}`)
    await s.req('POST', `/api/trash/note/${n.id}/restore`)
    expect((await s.req('POST', `/api/trash/item/${n.items[1].id}/restore`)).status).toBe(200)
    expect((await load(n)).items).toHaveLength(2)
  })
})

describe('juntar dos fichas', () => {
  const merge = (keep: string, otherId: string): Promise<{ status: number; data: Client }> =>
    s.req('POST', `/api/clients/${keep}/merge`, { otherId })

  it('pasa notas, números y nombres; cada nota sigue diciendo el suyo', async () => {
    const a = await newNote('María López')
    const b = await newNote('Mari Lopez G')
    const trashed = await s.req<Note>('POST', '/api/service-notes', {
      clientId: b.client.id,
      items: [{ brand: 'HP', defect: 'x' }],
      sendWhatsApp: false
    })
    await s.req('DELETE', url(trashed.data))
    await s.req('PUT', `/api/clients/${b.client.id}`, { notes: 'Paga con tarjeta' })
    expect((await merge(a.client.id, b.client.id)).status).toBe(200)

    const { data } = await client(a.client.id)
    expect(data).toMatchObject({
      name: 'María López',
      phone: a.client.phone,
      otherNames: 'Mari Lopez G',
      notes: 'Paga con tarjeta',
      noteCount: 2
    })
    expect(data.phones.map((p) => p.phone)).toEqual([b.client.phone])
    expect((await client(b.client.id)).status).toBe(404)
    expect(await load(b)).toMatchObject({
      clientId: a.client.id,
      clientName: 'Mari Lopez G',
      contactPhone: b.client.phone
    })
    // La que estaba en la Papelera también se fue con ella
    await s.req('POST', `/api/trash/note/${trashed.data.id}/restore`)
    expect((await load(trashed.data)).clientId).toBe(a.client.id)
  })

  it('si la que se queda no tiene teléfono, toma el de la otra', async () => {
    const a = await newNote('Sin tel', 1, { newClient: { name: 'Lupe' } })
    const b = await newNote('Lupe')
    await merge(a.client.id, b.client.id)
    const { data } = await client(a.client.id)
    expect(data).toMatchObject({ phone: b.client.phone, phones: [], otherNames: null })
  })

  it('no con ella misma ni con una que ya no está', async () => {
    const a = await newNote('Sola')
    expect((await merge(a.client.id, a.client.id)).status).toBe(400)
    expect((await merge(a.client.id, 'nadie')).status).toBe(404)
  })
})
