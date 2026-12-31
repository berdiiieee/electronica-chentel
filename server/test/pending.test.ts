import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

/** La barra de pendientes de Notas: cuenta igual que Estadísticas y que la lista que abre. */
let t: TestServer
let clientId: string

interface Note {
  id: string
  ticketNumber: string
  items: { id: string; status: string }[]
}
interface Counts {
  received: number
  open: number
  inRepair: number
  waiting: number
  toNotify: number
  notPicked: number
  old: number
}
type Pending = Counts & { oldest: { noteId: string; ticketNumber: string } | null }

const DAY = 24 * 60 * 60 * 1000
const ago = (days: number): number => Date.now() - days * DAY
const iso = (ms: number): string => encodeURIComponent(new Date(ms).toISOString())
/** De hace 10 días a hoy */
const RANGE = `from=${iso(ago(10))}&to=${iso(Date.now() + DAY)}`

/** Una nota recibida hace `days` días, con un aparato por estado */
async function make(
  days: number,
  ...states: Record<string, string | number | null>[]
): Promise<Note> {
  const r = await t.req<Note>('POST', '/api/service-notes', {
    clientId,
    items: states.map(() => ({ deviceType: 'tele', brand: 'LG', defect: 'No enciende' })),
    sendWhatsApp: false
  })
  expect(r.status).toBe(201)
  await t.exec('UPDATE service_notes SET date = ? WHERE id = ?', ago(days), r.data.id)
  for (const [i, state] of states.entries())
    for (const [column, value] of Object.entries(state))
      await t.exec(`UPDATE note_items SET ${column} = ? WHERE id = ?`, value, r.data.items[i].id)
  const has = (s: string): boolean => states.some((x) => (x.status ?? 'pending') === s)
  const status = has('pending')
    ? 'pending'
    : has('completed') || has('unrepairable')
      ? 'completed'
      : has('delivered')
        ? 'delivered'
        : 'cancelled'
  await t.exec('UPDATE service_notes SET status = ? WHERE id = ?', status, r.data.id)
  return r.data
}

const pending = async (qs = RANGE): Promise<Pending> =>
  (await t.req<Pending>('GET', `/api/service-notes/pending?${qs}`)).data
const list = async (qs: string): Promise<string[]> =>
  (await t.req<{ notes: Note[] }>('GET', `/api/service-notes?limit=500&${qs}`)).data.notes.map(
    (n) => n.id
  )

let repair: Note, mixed: Note, notified: Note, delivered: Note, earlier: Note

beforeAll(async () => {
  t = await startTestServer()
  const setup = await t.req('POST', '/api/setup/init', {
    businessName: 'Taller',
    pin: '1234',
    firstFolio: 700,
    recoveryCode: 'CHENT-AAAAA-BBBBB-CCCCC'
  })
  expect(setup.status).toBe(201)
  clientId = (
    await t.req<{ id: string }>('POST', '/api/clients', { name: 'Ana Prueba', phone: '0000004001' })
  ).data.id
  repair = await make(6, {})
  // Una sigue en reparación y la otra está lista sin avisar
  mixed = await make(3, {}, { status: 'completed' })
  notified = await make(2, { status: 'completed', notified_at: ago(1) })
  // Sin arreglo y ya se le recordó: espera al cliente
  await make(1, { status: 'unrepairable', reminded_at: ago(0) })
  await make(1, { status: 'cancelled' })
  // Llegó hace 40 días y se entregó hoy
  delivered = await make(40, { status: 'delivered', delivered_at: ago(0) })
  await t.exec('UPDATE service_notes SET delivered_at = ? WHERE id = ?', ago(0), delivered.id)
  await make(4, { status: 'delivered', delivered_at: ago(2) })
  earlier = await make(100, {})
})
afterAll(async () => {
  await t?.close()
})

describe('pendientes', () => {
  it('cuenta aparatos de lo que entró en el periodo, y los datos suman lo que falta', async () => {
    const p = await pending()
    expect(p).toMatchObject({
      received: 6,
      open: 5,
      inRepair: 2,
      waiting: 3,
      toNotify: 1,
      notPicked: 2,
      old: 0
    })
    expect(p.inRepair + p.toNotify + p.notPicked).toBe(p.open)
    // El más atrasado del periodo, no el de hace 100 días
    expect(p.oldest).toMatchObject({ noteId: repair.id, ticketNumber: repair.ticketNumber })
  })

  it('da lo mismo que "En el taller" de Estadísticas', async () => {
    expect((await t.req('POST', '/api/admin/unlock', { pin: '1234' })).status).toBe(200)
    for (const qs of [RANGE, '', `from=${iso(ago(200))}&to=${iso(ago(50))}`]) {
      const p = await pending(qs)
      const { shop } = (await t.req<{ shop: Counts }>('GET', `/api/stats?${qs}`)).data
      for (const key of [
        'received',
        'open',
        'inRepair',
        'waiting',
        'toNotify',
        'notPicked',
        'old'
      ] as const)
        expect(p[key], `${key} con ${qs || 'todo'}`).toBe(shop[key])
    }
  })

  it('no pide PIN y no dice dinero', async () => {
    await t.req('POST', '/api/admin/lock')
    const r = await t.req<Record<string, unknown>>('GET', `/api/service-notes/pending?${RANGE}`)
    expect(r.status).toBe(200)
    expect(Object.keys(r.data).filter((k) => /value|price|cost/i.test(k))).toEqual([])
  })

  it('cada botón abre justo esas notas', async () => {
    expect((await list(`${RANGE}&pending=repair`)).sort()).toEqual([repair.id, mixed.id].sort())
    expect(await list(`${RANGE}&pending=notify`)).toEqual([mixed.id])
    const pickup = await list(`${RANGE}&pending=pickup`)
    expect(pickup).toHaveLength(2)
    expect(pickup).toContain(notified.id)
    expect(await list(`${RANGE}&pending=open`)).toHaveLength(4)
  })

  it('el número de cada pestaña es lo que se ve al abrirla con la misma fecha', async () => {
    for (const extra of ['', '&pending=open', '&pending=notify']) {
      const c = (
        await t.req<Record<string, number>>('GET', `/api/service-notes/counts?${RANGE}${extra}`)
      ).data
      const qs = RANGE + extra
      expect(await list(qs)).toHaveLength(c.total)
      expect(await list(`${qs}&status=pending&age=recent`)).toHaveLength(c.pending)
      expect(await list(`${qs}&status=completed&age=recent`)).toHaveLength(c.completed)
      expect(await list(`${qs}&status=delivered`)).toHaveLength(c.delivered)
      expect(await list(`${qs}&age=old`)).toHaveLength(c.old)
    }
  })

  it('"Entregados" va por el día que se entregó; lo demás, por el que se recibió', async () => {
    expect(await list(`${RANGE}&status=delivered`)).toContain(delivered.id)
    expect(await list(RANGE)).not.toContain(delivered.id)
    expect(await list(RANGE)).not.toContain(earlier.id)
    // `to` no se incluye
    const [row] = await t.sql<{ date: bigint | number | string }>(
      'SELECT CAST(date AS INTEGER) AS date FROM service_notes WHERE id = ?',
      repair.id
    )
    const at = Number(row.date)
    expect(await list(`from=${iso(at)}&to=${iso(at + 1)}`)).toEqual([repair.id])
    expect(await list(`from=${iso(at - 1)}&to=${iso(at)}`)).toEqual([])
  })

  it('una fecha mal escrita se rechaza', async () => {
    for (const path of ['', '/counts', '/pending'])
      expect((await t.req('GET', `/api/service-notes${path}?from=ayer`)).status).toBe(400)
  })

  it('el Historial también se filtra por fecha', async () => {
    expect((await t.req('POST', '/api/admin/unlock', { pin: '1234' })).status).toBe(200)
    await t.req('PUT', '/api/settings', { businessName: 'Taller de prueba' })
    const now = await t.req<unknown[]>('GET', `/api/settings/audit?${RANGE}`)
    expect(now.data.length).toBeGreaterThan(0)
    const before = await t.req<unknown[]>(
      'GET',
      `/api/settings/audit?from=${iso(ago(20))}&to=${iso(ago(10))}`
    )
    expect(before.data).toEqual([])
  })
})
