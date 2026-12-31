import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

/** "Deshacer" lo que se acaba de marcar y poner al corriente varias notas viejas de una vez. */

interface Item {
  id: string
  status: string
  declined: boolean
  finalCost: string | null
  estimatedCost: string | null
  workDone: string | null
  notifiedAt: string | null
  readyAt: string | null
  deliveredAt: string | null
  warranty: object | null
}
interface Note {
  id: string
  ticketNumber: string
  status: string
  date: string
  deliveredAt: string | null
  depositUsedAt: string | null
  items: Item[]
  whatsappMessages: { kind: string; status: string }[]
  undoId?: string
}
type Failure = { error: string }

let s: TestServer
let phone = 5_000
beforeAll(async () => {
  s = await startTestServer()
})
afterAll(() => s.close())

async function newNote(items: object[] = [{}], extra: object = {}): Promise<Note> {
  const { status, data } = await s.req<Note>('POST', '/api/service-notes', {
    newClient: { name: 'Cliente Prueba', phone: `000000${++phone}` },
    items: items.map((i) => ({ deviceType: 'Laptop', brand: 'HP', defect: 'No prende', ...i })),
    sendWhatsApp: false,
    ...extra
  })
  expect(status).toBe(201)
  return data
}
const url = (n: Note): string => `/api/service-notes/${n.id}`
const load = async (n: Note): Promise<Note> => (await s.req<Note>('GET', url(n))).data
const undo = (id?: string): Promise<{ status: number; data: Failure & object }> =>
  s.req('POST', `/api/service-notes/undo/${id}`)
const close = (
  notes: Note[],
  action: string,
  extra: object = {}
): Promise<{ status: number; data: { count: number; undoId: string } & Failure }> =>
  s.req('POST', '/api/service-notes/close', { noteIds: notes.map((n) => n.id), action, ...extra })
/** Como si se hubiera recibido hace tantos días */
const age = (n: Note, days: number): Promise<void> =>
  s.exec(
    'UPDATE service_notes SET date = ? WHERE id = ?',
    new Date(Date.now() - days * 86_400_000),
    n.id
  )
const stats = async (
  from: Date | null = null
): Promise<{ repairs: { collected: number; delivered: number } }> =>
  (await import('../src/services/stats')).loadStats({ from, to: null })

describe('deshacer', () => {
  it('"listo" vuelve a como estaba y su aviso ya no sale', async () => {
    const n = await newNote()
    const before = n.items[0]
    const { data } = await s.req<Note>('POST', `${url(n)}/items/${before.id}/ready`, {
      finalCost: 850,
      workNotes: 'Se cambió la pila',
      sendWhatsApp: true
    })
    expect(data.items[0].status).toBe('completed')
    expect(await undo(data.undoId)).toMatchObject({ status: 200, data: { alreadyNotified: false } })
    const after = await load(n)
    expect(after.status).toBe('pending')
    expect(after.items[0]).toMatchObject({
      status: 'pending',
      readyAt: null,
      notifiedAt: null,
      finalCost: null,
      workDone: null
    })
    expect(after.whatsappMessages).toMatchObject([{ kind: 'ready', status: 'failed' }])
    // Solo una vez
    expect((await undo(data.undoId)).status).toBe(400)
  })

  it('"no quiso" regresa la revisión que tenía; si el aviso ya salió, lo dice', async () => {
    const n = await newNote([{ estimatedCost: 150 }])
    const { data } = await s.req<Note>('PUT', `${url(n)}/items/${n.items[0].id}`, {
      status: 'unrepairable',
      declined: true,
      estimatedCost: 300,
      sendWhatsApp: true
    })
    await s.exec("UPDATE whatsapp_messages SET status = 'sent' WHERE service_note_id = ?", n.id)
    expect((await undo(data.undoId)).data).toEqual({ alreadyNotified: true })
    const [item] = (await load(n)).items
    expect(item).toMatchObject({ status: 'pending', declined: false, notifiedAt: null })
    expect(Number(item.estimatedCost)).toBe(150)
  })

  it('de sin arreglo a listo, y de regreso a sin arreglo', async () => {
    const n = await newNote()
    const item = `${url(n)}/items/${n.items[0].id}`
    await s.req('PUT', item, { status: 'unrepairable', declined: true })
    const { data } = await s.req<Note>('POST', `${item}/ready`, { finalCost: 500 })
    await undo(data.undoId)
    expect((await load(n)).items[0]).toMatchObject({ status: 'unrepairable', declined: true })
  })

  it('si ya se entregó no se deshace, y lo corregido a mano se respeta', async () => {
    const n = await newNote()
    const item = `${url(n)}/items/${n.items[0].id}`
    const first = await s.req<Note>('POST', `${item}/ready`, { finalCost: 850 })
    await s.req('PUT', item, { finalCost: 900 })
    await undo(first.data.undoId)
    expect(Number((await load(n)).items[0].finalCost)).toBe(900)

    const again = await s.req<Note>('POST', `${item}/ready`, {})
    await s.req('POST', `${url(n)}/deliver`, { sendWhatsApp: false })
    const no = await undo(again.data.undoId)
    expect(no.status).toBe(400)
    expect(no.data.error).toContain('ya cambió')
    expect((await load(n)).status).toBe('delivered')
  })
})

describe('marcar varias', () => {
  it('"ya se entregaron" usa la fecha de entonces, sin garantía ni WhatsApp, y no infla lo de hoy', async () => {
    const a = await newNote([{}, {}], { deposit: 100 })
    const b = await newNote()
    await s.req('POST', `${url(a)}/items/${a.items[0].id}/ready`, { finalCost: 700 })
    await s.req('PUT', `${url(b)}/items/${b.items[0].id}`, { status: 'unrepairable' })
    await age(a, 200)
    await age(b, 150)
    const readyAt = new Date(Date.now() - 190 * 86_400_000)
    await s.exec('UPDATE note_items SET ready_at = ? WHERE id = ?', readyAt, a.items[0].id)
    const today = new Date(Date.now() - 3_600_000)
    const before = await stats(today)
    const beforeAll = await stats()

    const { status, data } = await close([a, b], 'delivered')
    expect(status).toBe(200)
    expect(data.count).toBe(2)
    const [na, nb] = [await load(a), await load(b)]
    expect(na.items.map((i) => i.status)).toEqual(['delivered', 'delivered'])
    expect(nb.items[0].status).toBe('unrepairable')
    expect(new Date(na.items[0].deliveredAt as string).getTime()).toBe(readyAt.getTime())
    expect(na.items[1].deliveredAt).toBe(na.date)
    expect([na.status, nb.status]).toEqual(['delivered', 'delivered'])
    expect(na.items.every((i) => !i.warranty)).toBe(true)
    expect(na.whatsappMessages).toEqual([])
    expect(na.depositUsedAt).toBeTruthy()
    expect((await stats(today)).repairs.delivered).toBe(before.repairs.delivered)

    expect((await undo(data.undoId)).status).toBe(200)
    const back = await load(a)
    expect(back.items.map((i) => i.status)).toEqual(['completed', 'pending'])
    expect(back.depositUsedAt).toBeNull()
    expect((await load(b)).items[0]).toMatchObject({ status: 'unrepairable', deliveredAt: null })
    expect((await stats()).repairs).toEqual(beforeAll.repairs)
  })

  it('"se quedaron" puede pasarlos a Mis productos, y deshacer los quita de ahí', async () => {
    const list = [await newNote(), await newNote()]
    const count = async (): Promise<number> =>
      Number((await s.sql<{ n: bigint }>('SELECT count(*) AS n FROM products'))[0].n)
    const before = await count()
    const { data } = await close(list, 'kept', { toProducts: true })
    expect(await count()).toBe(before + 2)
    expect((await load(list[0])).items[0].status).toBe('abandoned')
    expect((await undo(data.undoId)).status).toBe(200)
    expect(await count()).toBe(before)
    expect((await load(list[1])).status).toBe('pending')
  })

  it('a la Papelera y de regreso; lo que ya se cerró en la otra PC se salta', async () => {
    const [a, b] = [await newNote(), await newNote()]
    await s.req('POST', `${url(b)}/deliver`, { sendWhatsApp: false })
    const { data } = await close([a, b], 'trash')
    expect(data.count).toBe(1)
    expect((await s.req('GET', url(a))).status).toBe(404)
    expect((await load(b)).status).toBe('delivered')
    await undo(data.undoId)
    expect((await load(a)).status).toBe('pending')
    expect((await close([b], 'trash')).status).toBe(400)
  })

  it('aguanta 300 de una vez', async () => {
    const list: Note[] = []
    for (let i = 0; i < 300; i++) list.push(await newNote())
    const { status, data } = await close(list, 'delivered')
    expect(status).toBe(200)
    expect(data.count).toBe(300)
    expect((await undo(data.undoId)).status).toBe(200)
  }, 60_000)
})
