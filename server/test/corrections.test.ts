import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

/** Corregir errores: entregas, ventas, anticipos, garantías y clientes sin teléfono. */

interface Item {
  id: string
  status: string
  declined: boolean
  finalCost: string | null
  accessories: string | null
  deliveredAt: string | null
  warranty: { endDate: string } | null
  warrantyNow: { code: string; endDate: string; inShop: { code: string } | null } | null
}
interface Note {
  id: string
  ticketNumber: string
  status: string
  clientName: string | null
  contactPhone: string | null
  receivedBy: { name: string } | null
  deposit: string | null
  depositAt: string | null
  depositUsedAt: string | null
  depositReturned: boolean
  client: { id: string; name: string; phone: string | null }
  items: Item[]
  whatsappMessages: { kind: string; status: string; message: string }[]
}
interface Stats {
  repairs: { collected: number; delivered: number; unrepairable: number; declined: number }
  products: { unitsSold: number; revenue: number }
}
type Failure = { error: string }

let s: TestServer
let phone = 2_000
const nextPhone = (): string => `000000${++phone}`
beforeAll(async () => {
  s = await startTestServer()
})
afterAll(() => s.close())

async function newNote(items: object[] = [{}], extra: object = {}): Promise<Note> {
  const { status, data } = await s.req<Note>('POST', '/api/service-notes', {
    newClient: { name: 'Cliente Prueba', phone: nextPhone() },
    items: items.map((i) => ({ deviceType: 'Laptop', brand: 'HP', defect: 'No prende', ...i })),
    sendWhatsApp: false,
    ...extra
  })
  expect(status).toBe(201)
  return data
}
const url = (n: { id: string }): string => `/api/service-notes/${n.id}`
const load = async (n: { id: string }): Promise<Note> => (await s.req<Note>('GET', url(n))).data
const ready = (n: Note, i: Item, finalCost: number): Promise<unknown> =>
  s.req('POST', `${url(n)}/items/${i.id}/ready`, { finalCost })
async function deliver(n: Note, items: Item[], body: object = {}): Promise<Note> {
  const { status } = await s.req('POST', `${url(n)}/deliver`, {
    itemIds: items.map((i) => i.id),
    sendWhatsApp: false,
    ...body
  })
  expect(status).toBe(200)
  return load(n)
}
const undo = (
  n: Note,
  items: Item[]
): Promise<{ status: number; data: Failure & { note: Note } }> =>
  s.req('POST', `${url(n)}/undo-deliver`, { itemIds: items.map((i) => i.id) })
/** Sin pasar por la pantalla, que pide el PIN */
const stats = async (): Promise<Stats> =>
  (await import('../src/services/stats')).loadStats({ from: null, to: null })
const put = <T = Note>(n: Note, i: Item, body: object): Promise<{ status: number; data: T }> =>
  s.req<T>('PUT', `${url(n)}/items/${i.id}`, body)
/** Cambia la fecha en que vence la garantía de un aparato */
const warrantyEnds = (item: Item, days: number): Promise<void> =>
  s.exec(
    'UPDATE warranties SET end_date = ? WHERE note_item_id = ?',
    new Date(Date.now() + days * 86_400_000),
    item.id
  )

describe('se entregó por error', () => {
  it('vuelve a listo con su precio, sin garantía y sin contar en Estadísticas', async () => {
    const n = await newNote()
    await ready(n, n.items[0], 850)
    const before = await stats()
    const out = await deliver(n, n.items)
    expect(out.items[0].warranty).toBeTruthy()
    expect((await stats()).repairs.collected).toBe(before.repairs.collected + 850)

    const { status, data } = await undo(n, n.items)
    expect(status).toBe(200)
    expect(data.note.status).toBe('completed')
    expect(data.note.items[0]).toMatchObject({ status: 'completed', deliveredAt: null })
    expect(Number(data.note.items[0].finalCost)).toBe(850)
    expect(data.note.items[0].warranty).toBeNull()
    expect((await stats()).repairs).toEqual(before.repairs)
    // Y se puede volver a entregar
    expect((await deliver(n, n.items)).status).toBe('delivered')
  })

  it('lo que nunca se marcó como listo vuelve al taller; lo sin arreglo, a sin arreglo', async () => {
    const n = await newNote([{}, {}])
    await put(n, n.items[1], { status: 'unrepairable' })
    await deliver(n, n.items, { finalCosts: { [n.items[0].id]: 100 } })
    const { data } = await undo(n, n.items)
    expect(data.note.items.map((i) => i.status)).toEqual(['pending', 'unrepairable'])
    expect(data.note.items[1].deliveredAt).toBeNull()
  })

  it('el anticipo vuelve cuando ya no queda nada de esa entrega, no antes', async () => {
    const n = await newNote([{}, {}], { deposit: 200 })
    for (const i of n.items) await ready(n, i, 500)
    expect((await deliver(n, n.items)).depositUsedAt).toBeTruthy()
    const first = await undo(n, [n.items[0]])
    expect(first.data.note.depositUsedAt).toBeTruthy()
    const second = await undo(n, [n.items[1]])
    expect(second.data.note.depositUsedAt).toBeNull()
    expect(Number(second.data.note.deposit)).toBe(200)
  })

  it('el anticipo que se descontó en otra entrega no se toca', async () => {
    const n = await newNote([{}, {}], { deposit: 200 })
    for (const i of n.items) await ready(n, i, 500)
    await deliver(n, [n.items[0]])
    await new Promise((r) => setTimeout(r, 5))
    await deliver(n, [n.items[1]])
    const { data } = await undo(n, [n.items[1]])
    expect(data.note.depositUsedAt).toBeTruthy()
  })

  it('el WhatsApp de entregado que no ha salido se cancela', async () => {
    const n = await newNote()
    await ready(n, n.items[0], 850)
    await deliver(n, n.items, { sendWhatsApp: true })
    const { data } = await undo(n, n.items)
    expect(data.note.whatsappMessages.filter((m) => m.kind === 'delivered')).toMatchObject([
      { status: 'failed' }
    ])
    expect(data).toMatchObject({ alreadyNotified: false })
  })

  it('no deja si ya entró por garantía, y sí cuando esa nota se va a la Papelera', async () => {
    const n = await newNote()
    await deliver(n, n.items)
    const back = await s.req<Note>('POST', `${url(n)}/warranty`, { defect: 'Otra vez' })
    const no = await undo(n, n.items)
    expect(no.status).toBe(400)
    expect(no.data.error).toContain(`Primero manda ${back.data.ticketNumber} a la Papelera`)
    await s.req('DELETE', url(back.data))
    expect((await undo(n, n.items)).status).toBe(200)
  })

  it('no se puede regresar lo que no se ha entregado', async () => {
    const n = await newNote()
    expect((await undo(n, n.items)).status).toBe(400)
  })
})

describe('el cliente no quiso', () => {
  it('solo se cobra la revisión y cuenta aparte de los sin arreglo', async () => {
    const before = await stats()
    const n = await newNote([{ estimatedCost: 150 }], { deposit: 300 })
    const { data } = await put(n, n.items[0], {
      status: 'unrepairable',
      declined: true,
      estimatedCost: 150,
      finalCost: null,
      sendWhatsApp: true
    })
    expect(data.items[0].declined).toBe(true)
    expect(data.whatsappMessages[0]).toMatchObject({ kind: 'declined' })
    const out = await deliver(n, n.items)
    expect(Number(out.items[0].finalCost)).toBe(150)
    expect(out.items[0].warranty).toBeNull()
    const after = await stats()
    expect(after.repairs.declined).toBe(before.repairs.declined + 1)
    expect(after.repairs.unrepairable).toBe(before.repairs.unrepairable)
    // Dejó 300 y se cobran 150: los otros 150 se le regresan
    expect(after.repairs.collected).toBe(before.repairs.collected + 150)
  })
})

describe('cancelar por error y el anticipo', () => {
  it('si ya se le regresó, deja de contar y la nota lo dice', async () => {
    const before = await stats()
    const n = await newNote([{}], { deposit: 300 })
    const { data } = await put(n, n.items[0], { status: 'cancelled', depositReturned: true })
    expect(data).toMatchObject({ status: 'cancelled', depositReturned: true })
    expect(data.depositUsedAt).toBeTruthy()
    expect((await stats()).repairs.collected).toBe(before.repairs.collected)
  })

  it('si todavía no, se puede anotar después (una sola vez)', async () => {
    const n = await newNote([{}], { deposit: 300 })
    await put(n, n.items[0], { status: 'cancelled' })
    expect((await load(n)).depositReturned).toBe(false)
    expect((await s.req('POST', `${url(n)}/deposit/returned`)).status).toBe(200)
    expect((await s.req('POST', `${url(n)}/deposit/returned`)).status).toBe(400)
  })

  it('con otros aparatos pendientes no se regresa: ahí se descuenta', async () => {
    const n = await newNote([{}, {}], { deposit: 300 })
    expect((await put(n, n.items[0], { status: 'cancelled', depositReturned: true })).status).toBe(
      400
    )
    expect((await load(n)).items[0].status).toBe('pending')
    expect((await s.req('POST', `${url(n)}/deposit/returned`)).status).toBe(400)
  })

  it('si vuelve y deja otro anticipo, ese sí se descuenta', async () => {
    const n = await newNote([{}], { deposit: 300 })
    await put(n, n.items[0], { status: 'cancelled', depositReturned: true })
    await put(n, n.items[0], { status: 'pending' })
    await s.req('PUT', `${url(n)}/deposit`, { deposit: 100 })
    expect(await load(n)).toMatchObject({ depositUsedAt: null, depositReturned: false })
    expect((await deliver(n, n.items)).depositUsedAt).toBeTruthy()
  })
})

describe('garantía sobre garantía', () => {
  const back = (n: Note, body: object = {}): Promise<{ status: number; data: Note & Failure }> =>
    s.req('POST', `${url(n)}/warranty`, { defect: 'Otra vez', ...body })

  it('vale la de la última entrega, aunque sean menos días', async () => {
    const a = await newNote()
    await deliver(a, a.items, { warrantyDays: 30 })
    const b = (await back(a)).data
    await deliver(b, b.items, { warrantyDays: 7 })
    const seen = (await load(a)).items[0].warrantyNow
    expect(seen).toMatchObject({ code: b.ticketNumber, inShop: null })

    // La original sigue "vigente" por fecha, pero la que vale ya venció
    await warrantyEnds(b.items[0], -1)
    const no = await back(a)
    expect(no.status).toBe(400)
    expect(no.data.error).toContain('ya no está activa')
  })

  it('con la primera vencida, la de la última entrega sirve', async () => {
    const a = await newNote()
    await deliver(a, a.items)
    const b = (await back(a)).data
    await deliver(b, b.items, { warrantyDays: 60 })
    await warrantyEnds(a.items[0], -1)
    expect((await back(b)).status).toBe(201)
  })

  it('si ya está adentro lo dice, y no hace otra nota', async () => {
    const a = await newNote()
    await deliver(a, a.items)
    const b = (await back(a)).data
    const no = await back(a)
    expect(no.status).toBe(400)
    expect(no.data.error).toContain(b.ticketNumber)
    expect((await load(a)).items[0].warrantyNow?.inShop?.code).toBe(b.ticketNumber)
  })

  it('la nota nueva lleva a nombre de quién, quién recibió, qué dejó y su aviso', async () => {
    const owner = await newNote()
    const a = await newNote([{}], {
      newClient: undefined,
      clientId: owner.client.id,
      clientName: 'Su Hijo'
    })
    await deliver(a, a.items)
    const { prisma } = await import('../src/lib/prisma')
    const tech = await prisma.technician.create({ data: { name: 'Beto', nameKey: 'beto' } })
    const { data } = await back(a, {
      receivedById: tech.id,
      accessories: 'Cargador',
      sendWhatsApp: true
    })
    expect(data.clientName).toBe('Su Hijo')
    expect(data.receivedBy?.name).toBe(tech.name)
    expect(data.items[0].accessories).toBe('Cargador')
    expect(data.whatsappMessages[0]).toMatchObject({ kind: 'received' })
    expect(data.whatsappMessages[0].message).toContain('Cargador')
  })
})

describe('regresar una venta', () => {
  interface Product {
    id: string
    status: string
    quantity: number
    salePrice: string | null
    soldAt: string | null
    sales: { id: string; quantity: number; unitPrice: string }[]
  }
  const make = async (quantity: number): Promise<Product> =>
    (
      await s.req<Product>('POST', '/api/products', {
        description: 'Laptop de prueba',
        quantity,
        purchasePrice: 100,
        status: 'for_sale'
      })
    ).data
  const sell = async (p: Product, quantity: number, unitPrice: number): Promise<Product> =>
    (await s.req<Product>('POST', `/api/products/${p.id}/sell`, { quantity, unitPrice })).data
  const giveBack = (
    p: Product,
    saleId: string,
    quantity?: number
  ): Promise<{ status: number; data: Product }> =>
    s.req<Product>('POST', `/api/products/${p.id}/sales/${saleId}/undo`, { quantity })

  it('vuelve a "En venta" y deja de contar', async () => {
    const before = await stats()
    const p = await make(1)
    const sold = await sell(p, 1, 500)
    expect(sold.status).toBe('sold')
    const { data } = await giveBack(p, sold.sales[0].id)
    expect(data).toMatchObject({
      status: 'for_sale',
      quantity: 1,
      salePrice: null,
      soldAt: null,
      sales: []
    })
    expect((await stats()).products.revenue).toBe(before.products.revenue)
    expect((await giveBack(p, sold.sales[0].id)).status).toBe(404)
  })

  it('de un lote, solo las que regresan', async () => {
    const p = await make(3)
    await sell(p, 1, 400)
    const sold = await sell(p, 2, 500)
    const sale = sold.sales.find((x) => Number(x.unitPrice) === 500)!
    expect((await giveBack(p, sale.id, 3)).status).toBe(400)
    const { data } = await giveBack(p, sale.id, 1)
    expect(data).toMatchObject({ status: 'for_sale', quantity: 1 })
    expect(data.sales.map((x) => x.quantity).sort()).toEqual([1, 1])
    const rest = await giveBack(p, sale.id)
    expect(rest.data.quantity).toBe(2)
    expect(Number(rest.data.salePrice)).toBe(400)
  })
})

describe('clientes sin teléfono', () => {
  it('se guarda la nota sin avisos, y cada uno es su propia ficha', async () => {
    const a = await newNote([{}], { newClient: { name: 'Doña Lupe' }, sendWhatsApp: true })
    const b = await newNote([{}], { newClient: { name: 'Don Beto', phone: null } })
    expect(a.client.phone).toBeNull()
    expect(a.whatsappMessages).toEqual([])
    expect(b.client.id).not.toBe(a.client.id)
    await ready(a, a.items[0], 100)
    expect((await deliver(a, a.items, { sendWhatsApp: true })).status).toBe('delivered')
  })

  it('su número se le agrega después desde la nota', async () => {
    const n = await newNote([{}], { newClient: { name: 'Doña Lupe' } })
    const number = nextPhone()
    await s.req('PUT', `${url(n)}/contact`, { contactPhone: number })
    expect(await load(n)).toMatchObject({ contactPhone: number, client: { phone: number } })
  })

  it('en su ficha se puede quitar, y lo que está en el taller deja de avisar ahí', async () => {
    const n = await newNote()
    const { status } = await s.req('PUT', `/api/clients/${n.client.id}`, { phone: null })
    expect(status).toBe(200)
    expect(await load(n)).toMatchObject({ contactPhone: null, client: { phone: null } })
  })

  it('con otros números no se queda sin principal', async () => {
    const n = await newNote()
    await s.req('POST', `/api/clients/${n.client.id}/phones`, { phone: nextPhone() })
    expect((await s.req('PUT', `/api/clients/${n.client.id}`, { phone: null })).status).toBe(400)
  })

  it('se registra desde Clientes', async () => {
    const { status, data } = await s.req<{ phone: null }>('POST', '/api/clients', {
      name: 'Sin Tel'
    })
    expect(status).toBe(201)
    expect(data.phone).toBeNull()
  })
})
