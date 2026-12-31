import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'
import { computeStats, type StatsInput, type StatsItem } from '../src/lib/stats'

const d = (s: string): Date => new Date(`${s}T12:00:00`)

function item(over: Partial<StatsItem> = {}): StatsItem {
  return {
    status: 'pending',
    deviceType: 'Televisión',
    technician: null,
    finalCost: null,
    estimatedCost: null,
    receivedAt: d('2026-11-02'),
    readyAt: null,
    deliveredAt: null,
    abandonedAt: null,
    warranty: false,
    uses: [],
    ...over
  }
}

const empty: StatsInput = { deposits: [], items: [], products: [], parts: [], uses: [] }
const NOV = { from: new Date(2026, 10, 1), to: new Date(2026, 11, 1) }
const NOW = d('2026-12-20')

describe('cuentas (sin base)', () => {
  it('cobrado = costo final de lo entregado en el periodo, con piezas y tiempos', () => {
    const s = computeStats(
      {
        ...empty,
        items: [
          item({
            status: 'delivered',
            technician: 'Beto',
            finalCost: 900,
            readyAt: d('2026-11-05'),
            deliveredAt: d('2026-11-07'),
            uses: [{ quantity: 2, unitCost: 50 }]
          }),
          item({
            status: 'delivered',
            technician: 'Beto',
            finalCost: 300,
            readyAt: d('2026-11-03'),
            deliveredAt: d('2026-11-10')
          }),
          // Entregado sin costo final: no suma, pero se avisa
          item({ status: 'delivered', deliveredAt: d('2026-11-11'), readyAt: d('2026-11-11') }),
          // Sin arreglo, se cobró la revisión
          item({
            status: 'unrepairable',
            finalCost: 150,
            readyAt: d('2026-11-04'),
            deliveredAt: d('2026-11-06')
          }),
          // Entregado en diciembre: fuera del periodo
          item({ status: 'delivered', finalCost: 5000, deliveredAt: d('2026-12-02') }),
          item({ status: 'cancelled', deliveredAt: d('2026-11-09'), finalCost: 999 })
        ]
      },
      NOV,
      NOW
    )
    expect(s.repairs.received).toBe(6)
    expect(s.repairs.cancelled).toBe(1)
    expect(s.repairs.delivered).toBe(3)
    expect(s.repairs.returnedUnrepaired).toBe(1)
    expect(s.repairs.collected).toBe(1350)
    expect(s.repairs.withoutCost).toBe(1)
    expect(s.repairs.averageTicket).toBe(600) // (900 + 300) / 2 con costo
    expect(s.repairs.partsCost).toBe(100)
    expect(s.repairs.unrepairable).toBe(1)
    // Recibido el 2: listo el 3, 4, 5 y 11 → mediana entre 2 y 3 días
    expect(s.repairs.daysToReady).toBe(2.5)
    expect(s.repairs.byTechnician).toEqual([
      { name: 'Beto', count: 2, amount: 1200 },
      { name: 'Sin técnico', count: 1, amount: 0 }
    ])
    // Los 12 meses terminan en el de hoy (diciembre), sin importar el periodo
    expect(s.months.at(-1)).toMatchObject({ month: '2026-12', repairs: 5000 })
    expect(s.months.at(-2)).toMatchObject({ month: '2026-11', repairs: 1350 })
    expect(s.months).toHaveLength(12)
  })

  it('lo que sigue en el taller cuenta solo lo que entró en el periodo', () => {
    const input: StatsInput = {
      ...empty,
      items: [
        item({ status: 'pending', receivedAt: d('2026-12-18') }),
        item({ status: 'completed', finalCost: 400, receivedAt: d('2026-12-10') }),
        item({ status: 'unrepairable', estimatedCost: 100, receivedAt: d('2026-12-10') }),
        item({ status: 'completed', receivedAt: d('2026-08-01') }), // +90 días, sin precio
        item({ status: 'unrepairable', receivedAt: d('2026-12-05'), deliveredAt: d('2026-12-11') }), // ya se regresó
        item({ status: 'cancelled', receivedAt: d('2026-12-06') })
      ],
      // El anticipo de una nota de diciembre con aparatos listos se resta de lo por cobrar
      deposits: [
        {
          amount: 50,
          at: d('2026-12-10'),
          usedAt: null,
          receivedAt: d('2026-12-10'),
          waiting: true
        }
      ]
    }
    const DEC = { from: new Date(2026, 11, 1), to: new Date(2027, 0, 1) }
    expect(computeStats(input, DEC, NOW).shop).toEqual({
      received: 4,
      open: 3,
      inRepair: 1,
      waiting: 2,
      toNotify: 2,
      notPicked: 0,
      waitingValue: 450,
      waitingWithoutPrice: 0,
      old: 0,
      oldValue: 0
    })
    // Todo: también las viejas
    expect(computeStats(input, { from: null, to: null }, NOW).shop).toEqual({
      received: 5,
      open: 4,
      inRepair: 1,
      waiting: 3,
      toNotify: 3,
      notPicked: 0,
      waitingValue: 450,
      waitingWithoutPrice: 1,
      old: 1,
      oldValue: 0
    })
    // Noviembre: no entró nada
    expect(computeStats(input, NOV, NOW).shop).toMatchObject({ received: 0, open: 0, old: 0 })
  })

  it('productos: ganancia por venta con las refacciones repartidas en el lote', () => {
    const s = computeStats(
      {
        ...empty,
        products: [
          {
            id: 'p1',
            description: 'Tele Samsung',
            purchasePrice: 1000,
            originalQuantity: 2,
            quantity: 1,
            partsCost: 200, // 100 por unidad
            expectedPrice: 2500,
            status: 'for_sale',
            createdAt: d('2026-11-03'),
            sales: [{ quantity: 1, unitPrice: 2000, soldAt: d('2026-11-20') }]
          },
          {
            id: 'p2',
            description: 'Bocina',
            purchasePrice: 500,
            originalQuantity: 1,
            quantity: 0,
            partsCost: 0,
            expectedPrice: null,
            status: 'sold',
            createdAt: d('2026-10-01'),
            sales: [{ quantity: 1, unitPrice: 400, soldAt: d('2026-11-21') }] // abajo del costo
          }
        ],
        parts: [
          {
            origin: 'purchased',
            purchasePrice: 10,
            quantity: 3,
            used: 2,
            createdAt: d('2026-11-05')
          },
          {
            origin: 'purchased',
            purchasePrice: null,
            quantity: 1,
            used: 0,
            createdAt: d('2026-11-06')
          },
          {
            origin: 'from_product',
            purchasePrice: 500,
            quantity: 1,
            used: 0,
            createdAt: d('2026-11-07')
          }
        ],
        uses: [
          { quantity: 2, unitCost: 10, createdAt: d('2026-11-08'), linked: true },
          { quantity: 1, unitCost: 10, createdAt: d('2026-10-08'), linked: false }
        ]
      },
      NOV,
      NOW
    )
    expect(s.products.unitsSold).toBe(2)
    expect(s.products.revenue).toBe(2400)
    expect(s.products.costOfSold).toBe(1600) // 1100 + 500
    expect(s.products.profit).toBe(800)
    expect(s.products.belowCost).toBe(1)
    expect(s.products.invested).toBe(2200) // solo la tele se compró en noviembre
    expect(s.products.top[0]).toMatchObject({ id: 'p1', profit: 900 })
    expect(s.products.stockUnits).toBe(1)
    expect(s.products.stockCost).toBe(1100)
    expect(s.products.stockExpected).toBe(2500)
    expect(s.products.sentToParts).toBe(1)
    expect(s.products.sentToPartsCost).toBe(500)
    expect(s.parts.boughtPieces).toBe(6)
    expect(s.parts.boughtCost).toBe(50)
    expect(s.parts.boughtWithoutPrice).toBe(1)
    expect(s.parts.usedPieces).toBe(2)
    expect(s.parts.usedLinkedPieces).toBe(2)
    expect(s.parts.stockPieces).toBe(5)
  })

  it('"Todo" no tiene fechas y los grupos chicos se juntan en "Otros"', () => {
    const types = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']
    const s = computeStats(
      {
        ...empty,
        items: types.map((t, i) =>
          item({
            deviceType: t,
            status: 'delivered',
            finalCost: 100 * (i + 1),
            deliveredAt: d('2025-01-10')
          })
        )
      },
      { from: null, to: null },
      NOW
    )
    expect(s.range).toEqual({ from: null, to: null })
    expect(s.repairs.byDeviceType).toHaveLength(8)
    expect(s.repairs.byDeviceType[0]).toEqual({ name: 'J', count: 1, amount: 1000 })
    expect(s.repairs.byDeviceType.at(-1)).toEqual({ name: 'Otros', count: 3, amount: 600 })
  })
})

/* ------------------------------------------------------------------ */

type Part = { id: string; quantity: number; status: string; uses?: { quantity: number }[] }
type Note = { id: string; ticketNumber: string; items: { id: string; letter: string }[] }
type Err = { error: string; code?: string }

let t: TestServer

beforeAll(async () => {
  t = await startTestServer()
  const setup = await t.req('POST', '/api/setup/init', {
    businessName: 'Taller',
    pin: '1234',
    firstFolio: 700,
    recoveryCode: 'CHENT-AAAAA-BBBBB-CCCCC'
  })
  expect(setup.status).toBe(201)
})
afterAll(async () => {
  await t?.close()
})

async function newPart(quantity: number, purchasePrice: number): Promise<Part> {
  const r = await t.req<Part>('POST', '/api/parts', { name: 'Flyback', quantity, purchasePrice })
  expect(r.status).toBe(201)
  return r.data
}

async function newNote(devices: number): Promise<Note> {
  const c = await t.req<{ id: string }>('POST', '/api/clients', {
    name: `Cliente ${devices}`,
    phone: `000000300${devices}`
  })
  const items = Array.from({ length: devices }, () => ({
    deviceType: 'tele',
    brand: 'LG',
    defect: 'No enciende'
  }))
  const r = await t.req<Note>('POST', '/api/service-notes', {
    clientId: c.data.id,
    items,
    sendWhatsApp: false
  })
  expect(r.status).toBe(201)
  return r.data
}

describe('"Usé…" con cantidad', () => {
  it('descuenta de varias compras en orden, guarda el equipo y se puede deshacer', async () => {
    const old = await newPart(2, 40)
    const recent = await newPart(5, 60)
    const note = await newNote(1)

    const r = await t.req<{ useIds: string[]; parts: Part[]; noteCode: string }>(
      'POST',
      '/api/parts/consume',
      { partIds: [old.id, recent.id], quantity: 3, noteCode: note.ticketNumber.replace('ID-', '') }
    )
    expect(r.status).toBe(200)
    expect(r.data.useIds).toHaveLength(2)
    expect(r.data.noteCode).toBe(note.ticketNumber)
    const byId = new Map(r.data.parts.map((p) => [p.id, p]))
    expect(byId.get(old.id)).toMatchObject({ quantity: 0, status: 'out_of_stock' })
    expect(byId.get(recent.id)).toMatchObject({ quantity: 4, status: 'available' })

    // Se ve en la nota, con el costo de cada compra
    const detail = await t.req<{ items: { partUses: { quantity: number; unitCost: number }[] }[] }>(
      'GET',
      `/api/service-notes/${note.id}`
    )
    expect(detail.data.items[0].partUses.map((u) => [u.quantity, u.unitCost]).sort()).toEqual([
      [1, 60],
      [2, 40]
    ])

    const undo = await t.req<{ restored: number }>('POST', '/api/parts/uses/undo', {
      useIds: r.data.useIds
    })
    expect(undo.data.restored).toBe(3)
    const back = await t.req<Part>('GET', `/api/parts/${old.id}`)
    expect(back.data).toMatchObject({ quantity: 2, status: 'available' })
  })

  it('todo o nada: si no alcanzan no descuenta ninguna', async () => {
    const p = await newPart(2, 10)
    const r = await t.req<Err>('POST', '/api/parts/consume', { partIds: [p.id], quantity: 3 })
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('Solo quedan 2 piezas')
    expect((await t.req<Part>('GET', `/api/parts/${p.id}`)).data.quantity).toBe(2)
  })

  it('el ID del equipo: con varios aparatos pide la letra', async () => {
    const p = await newPart(3, 10)
    const note = await newNote(2)
    const seq = note.ticketNumber.replace('ID-', '')
    const noLetter = await t.req<Err>('POST', '/api/parts/consume', {
      partIds: [p.id],
      quantity: 1,
      noteCode: seq
    })
    expect(noLetter.status).toBe(400)
    expect(noLetter.data.error).toBe(
      `${note.ticketNumber} tiene 2 aparatos: escribe ${seq}-A o ${seq}-B`
    )
    const missing = await t.req<Err>('POST', '/api/parts/consume', {
      partIds: [p.id],
      quantity: 1,
      noteCode: '99999'
    })
    expect(missing.data.error).toBe('No hay ninguna nota ID-99999')
    const ok = await t.req<{ noteCode: string }>('POST', '/api/parts/consume', {
      partIds: [p.id],
      quantity: 1,
      noteCode: `${seq}b`
    })
    expect(ok.data.noteCode).toBe(`${note.ticketNumber}-B`)
    expect((await t.req<Part>('GET', `/api/parts/${p.id}`)).data.quantity).toBe(2)
  })

  it('el "Usé 1" de antes también queda en el historial', async () => {
    const p = await newPart(2, 25)
    const r = await t.req<Part>('POST', `/api/parts/${p.id}/use`, {})
    expect(r.data.quantity).toBe(1)
    expect(r.data.uses?.map((u) => u.quantity)).toEqual([1])
  })
})

describe('Estadísticas', () => {
  it('pide el PIN del encargado', async () => {
    await t.req('POST', '/api/admin/lock')
    const r = await t.req<Err>('GET', '/api/stats')
    expect(r.status).toBe(403)
    expect(r.data.code).toBe('ADMIN_REQUIRED')
  })

  it('con PIN da las cuentas, y valida las fechas', async () => {
    expect((await t.req('POST', '/api/admin/unlock', { pin: '1234' })).status).toBe(200)
    const note = await newNote(3)
    const [a] = note.items
    await t.req('POST', `/api/service-notes/${note.id}/items/${a.id}/ready`, { finalCost: 750 })
    await t.req('POST', `/api/service-notes/${note.id}/deliver`, {
      itemIds: [a.id],
      sendWhatsApp: false
    })

    const from = new Date(Date.now() - 3600_000).toISOString()
    const r = await t.req<{
      repairs: { delivered: number; collected: number; daysToReady: number }
      shop: { inRepair: number }
    }>('GET', `/api/stats?from=${encodeURIComponent(from)}`)
    expect(r.status).toBe(200)
    expect(r.data.repairs.delivered).toBe(1)
    expect(r.data.repairs.collected).toBe(750)
    expect(r.data.repairs.daysToReady).toBe(0)
    expect(r.data.shop.inRepair).toBeGreaterThanOrEqual(2)

    const bad = await t.req<Err>('GET', '/api/stats?from=ayer')
    expect(bad.status).toBe(400)
    expect(bad.data.error).toBe('Fecha inválida')
  })
})
