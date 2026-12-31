import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

type Item = {
  id: string
  letter: string
  status: string
  finalCost: number | null
  accessories: string | null
  reminderCount: number
  remindedAt: string | null
  abandonedAt: string | null
}
type Note = {
  id: string
  ticketNumber: string
  status: string
  deposit: number | null
  depositAt: string | null
  depositUsedAt: string | null
  items: Item[]
  whatsappMessages: { message: string }[]
}
type Err = { error: string; code?: string }

const DAY = 24 * 60 * 60 * 1000
let t: TestServer
let phoneSeq = 0

beforeAll(async () => {
  t = await startTestServer()
  const setup = await t.req('POST', '/api/setup/init', {
    businessName: 'Taller',
    pin: '1234',
    firstFolio: 900,
    recoveryCode: 'CHENT-AAAAA-BBBBB-CCCCC'
  })
  expect(setup.status).toBe(201)
})
afterAll(async () => {
  await t?.close()
})

async function newNote(body: Record<string, unknown>): Promise<Note> {
  phoneSeq += 1
  const c = await t.req<{ id: string }>('POST', '/api/clients', {
    name: `Cliente ${phoneSeq}`,
    phone: `00000040${String(phoneSeq).padStart(2, '0')}`
  })
  const r = await t.req<Note>('POST', '/api/service-notes', {
    clientId: c.data.id,
    sendWhatsApp: true,
    ...body
  })
  expect(r.status).toBe(201)
  return r.data
}

const tv = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  deviceType: 'TV',
  brand: 'LG',
  defect: 'No enciende',
  ...extra
})

const get = async (id: string): Promise<Note> =>
  (await t.req<Note>('GET', `/api/service-notes/${id}`)).data

/** Los WhatsApp se guardan un momento después de responder: espera a que estén (máx. 2 s). */
async function messagesOf(id: string, atLeast = 1): Promise<string[]> {
  let messages = (await get(id)).whatsappMessages
  for (let i = 0; i < 80 && messages.length < atLeast; i++) {
    await new Promise((r) => setTimeout(r, 25))
    messages = (await get(id)).whatsappMessages
  }
  return messages.map((m) => m.message)
}

describe('Recibir: accesorios y anticipo', () => {
  it('guarda lo que dejó y lo manda en el WhatsApp de recibido, con el anticipo', async () => {
    const n = await newNote({ items: [tv({ accessories: 'Control, Base' })], deposit: 200 })
    expect(n.items[0].accessories).toBe('Control, Base')
    expect(n.deposit).toBe(200)
    expect(n.depositAt).not.toBeNull()
    const [msg] = await messagesOf(n.id)
    expect(msg).toContain('DEJÓ: Control, Base')
    expect(msg).toContain('ANTICIPO: $200.00')
  })

  it('sin anticipo, la línea no sale', async () => {
    const n = await newNote({ items: [tv()] })
    const [msg] = await messagesOf(n.id)
    expect(msg).not.toContain('ANTICIPO')
    expect(msg).not.toContain('DEJÓ')
  })

  it('el anticipo se descuenta una sola vez, en la primera entrega', async () => {
    const n = await newNote({ items: [tv(), tv({ brand: 'Sony' })], deposit: 300 })
    const [a, b] = n.items
    await t.req('POST', `/api/service-notes/${n.id}/items/${a.id}/ready`, {
      finalCost: 900,
      sendWhatsApp: true
    })
    // El aviso de listo dice cuánto resta (se encola justo después de responder)
    const [ready] = await messagesOf(n.id, 2)
    expect(ready).toContain('ANTICIPO: $300.00')
    expect(ready).toContain('RESTA: $600.00')

    const d1 = await t.req<{ depositApplied: number }>(
      'POST',
      `/api/service-notes/${n.id}/deliver`,
      { itemIds: [a.id], sendWhatsApp: false }
    )
    expect(d1.data.depositApplied).toBe(300)
    expect((await get(n.id)).depositUsedAt).not.toBeNull()

    // Ya descontado: no se puede cambiar y la segunda entrega no lo vuelve a restar
    const change = await t.req<Err>('PUT', `/api/service-notes/${n.id}/deposit`, {
      deposit: 100
    })
    expect(change.data.error).toBe('El anticipo ya se descontó al entregar')
    await t.req('POST', `/api/service-notes/${n.id}/items/${b.id}/ready`, { finalCost: 400 })
    const d2 = await t.req<{ depositApplied: number }>(
      'POST',
      `/api/service-notes/${n.id}/deliver`,
      { itemIds: [b.id], sendWhatsApp: false }
    )
    expect(d2.data.depositApplied).toBe(0)
  })

  it('se puede poner o quitar el anticipo después', async () => {
    const n = await newNote({ items: [tv()] })
    const put = await t.req<Note>('PUT', `/api/service-notes/${n.id}/deposit`, { deposit: '150' })
    expect(put.data.deposit).toBe(150)
    const off = await t.req<Note>('PUT', `/api/service-notes/${n.id}/deposit`, { deposit: '' })
    expect(off.data.deposit).toBeNull()
    expect(off.data.depositAt).toBeNull()
  })
})

describe('Lo que dejó: un solo campo con sugerencias por aparato', () => {
  it('se guarda limpio, sin comas de más ni repetidos', async () => {
    const n = await newNote({ items: [tv({ accessories: ' Control,, base , Control, ' })] })
    expect(n.items[0].accessories).toBe('Control, base')
  })

  it('sugiere lo común del aparato y lo que más se ha escrito va primero', async () => {
    type Sug = { accessories: string[] }
    const first = await t.req<Sug>('GET', '/api/device-types/tele/suggestions')
    expect(first.data.accessories.slice(0, 2)).toEqual(['Control', 'Base'])
    // Lo escrito una sola vez no se sugiere; repetido sí, y lo más usado sube
    await newNote({ items: [tv({ deviceType: 'TV / Television', accessories: 'Bocinas, Base' })] })
    let sug = await t.req<Sug>('GET', '/api/device-types/TV/suggestions')
    expect(sug.data.accessories).not.toContain('Bocinas')
    await newNote({ items: [tv({ deviceType: 'TV / Television', accessories: 'bocinas, Base' })] })
    sug = await t.req<Sug>('GET', '/api/device-types/TV/suggestions')
    expect(sug.data.accessories[0]).toBe('Base')
    expect(sug.data.accessories).toContain('Bocinas')
    const cel = await t.req<Sug>('GET', '/api/device-types/celular/suggestions')
    expect(cel.data.accessories).toContain('Chip')
    const other = await t.req<Sug>('GET', '/api/device-types/Licuadora%20vieja/suggestions')
    expect(other.data.accessories).toContain('Cargador')
  })
})

describe('Precio al entregar', () => {
  it('cada aparato guarda lo que se cobró, y el historial lo dice', async () => {
    const n = await newNote({ items: [tv(), tv({ brand: 'Sony', estimatedCost: 150 })] })
    const [a, b] = n.items
    await t.req('PUT', `/api/service-notes/${n.id}/items/${b.id}`, { status: 'unrepairable' })
    const r = await t.req<{ delivered: { code: string; price: number | null }[] }>(
      'POST',
      `/api/service-notes/${n.id}/deliver`,
      { itemIds: [a.id, b.id], finalCosts: { [a.id]: 850, [b.id]: '100' }, sendWhatsApp: false }
    )
    expect(r.status).toBe(200)
    const items = (await get(n.id)).items
    expect(items.find((i) => i.id === a.id)?.finalCost).toBe(850)
    expect(items.find((i) => i.id === b.id)?.finalCost).toBe(100)
    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    const log = await t.req<{ action: string; summary: string }[]>('GET', '/api/settings/audit')
    const entry = log.data.find((e) => e.action === 'deliver')?.summary ?? ''
    expect(entry).toContain(`${n.ticketNumber}-A ($850.00)`)
    expect(entry).toContain(`${n.ticketNumber}-B ($100.00)`)
  })

  it('sin arreglo se puede devolver sin cobrar la revisión', async () => {
    const n = await newNote({ items: [tv({ estimatedCost: 150 })] })
    const [a] = n.items
    await t.req('PUT', `/api/service-notes/${n.id}/items/${a.id}`, { status: 'unrepairable' })
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, {
      finalCosts: { [a.id]: null },
      sendWhatsApp: false
    })
    expect((await get(n.id)).items[0].finalCost).toBeNull()
  })

  it('sin precio se puede entregar (la pantalla avisa antes) y queda "sin precio"', async () => {
    const n = await newNote({ items: [tv()] })
    const [a] = n.items
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
    expect((await get(n.id)).items[0].finalCost).toBeNull()
    const log = await t.req<{ action: string; summary: string }[]>('GET', '/api/settings/audit')
    expect(log.data.find((e) => e.action === 'deliver')?.summary).toContain(
      `${n.ticketNumber} (sin precio)`
    )
    expect(a.status).toBe('pending')
  })
})

describe('Sin arreglo: se cobra la revisión', () => {
  it('al devolverlo queda como costo final el de revisión', async () => {
    const n = await newNote({ items: [tv({ estimatedCost: 150 })] })
    const [a] = n.items
    await t.req('PUT', `/api/service-notes/${n.id}/items/${a.id}`, { status: 'unrepairable' })
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
    const item = (await get(n.id)).items[0]
    expect(item.status).toBe('unrepairable')
    expect(item.finalCost).toBe(150)
  })

  it('la revisión que se anota al marcarlo se cobra al devolverlo, no el costo final de antes', async () => {
    const n = await newNote({ items: [tv({ estimatedCost: 100 })] })
    const [a] = n.items
    const url = `/api/service-notes/${n.id}/items/${a.id}`
    // Quedó listo en $900, regresó al taller y al final no tuvo arreglo
    await t.req('POST', `${url}/ready`, { finalCost: 900, sendWhatsApp: false })
    await t.req('PUT', url, { status: 'pending' })
    // Lo que manda la ventana "No tiene arreglo"
    const r = await t.req('PUT', url, {
      status: 'unrepairable',
      estimatedCost: 250,
      finalCost: null
    })
    expect(r.status).toBe(200)
    let item = (await get(n.id)).items[0]
    expect(item).toMatchObject({ status: 'unrepairable', estimatedCost: 250, finalCost: null })
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
    item = (await get(n.id)).items[0]
    expect(item.finalCost).toBe(250)
  })
})

describe('Recordatorios (a mano)', () => {
  it('sale en la lista cuando lleva los días y "Mandar recordatorio" lo reinicia', async () => {
    const n = await newNote({ items: [tv()] })
    const [a] = n.items
    await t.req('POST', `/api/service-notes/${n.id}/items/${a.id}/ready`, { finalCost: 500 })
    type List = { days: number; notes: { id: string; reminders: number }[] }
    let list = await t.req<List>('GET', '/api/service-notes/reminders')
    expect(list.data.days).toBe(7)
    expect(list.data.notes.map((x) => x.id)).not.toContain(n.id)

    // Listo hace 10 días
    await t.exec(`UPDATE note_items SET ready_at = ? WHERE id = ?`, Date.now() - 10 * DAY, a.id)
    list = await t.req<List>('GET', '/api/service-notes/reminders')
    expect(list.data.notes.map((x) => x.id)).toContain(n.id)
    const counts = await t.req<{ remind: number }>('GET', '/api/service-notes/pending')
    expect(counts.data.remind).toBeGreaterThanOrEqual(1)

    const r = await t.req<{ queued: boolean; note: Note }>(
      'POST',
      `/api/service-notes/${n.id}/remind`
    )
    expect(r.data.queued).toBe(true)
    expect(r.data.note.items[0].reminderCount).toBe(1)
    expect(r.data.note.whatsappMessages[0].message).toContain('te recordamos')
    list = await t.req<List>('GET', '/api/service-notes/reminders')
    expect(list.data.notes.map((x) => x.id)).not.toContain(n.id)
  })

  it('las notas de más de 90 días no salen (van en "+90 días")', async () => {
    const n = await newNote({ items: [tv()] })
    const [a] = n.items
    await t.req('POST', `/api/service-notes/${n.id}/items/${a.id}/ready`, { finalCost: 500 })
    await t.exec(`UPDATE note_items SET ready_at = ? WHERE id = ?`, Date.now() - 100 * DAY, a.id)
    await t.exec(`UPDATE service_notes SET date = ? WHERE id = ?`, Date.now() - 120 * DAY, n.id)
    type List = { notes: { id: string }[] }
    const list = await t.req<List>('GET', '/api/service-notes/reminders')
    expect(list.data.notes.map((x) => x.id)).not.toContain(n.id)
    const counts = await t.req<{ remindDays: number }>('GET', '/api/service-notes/pending')
    expect(counts.data.remindDays).toBe(7)
  })

  it('no hay recordatorio si nada espera a que lo recojan', async () => {
    const n = await newNote({ items: [tv()] })
    const r = await t.req<Err>('POST', `/api/service-notes/${n.id}/remind`)
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('No hay aparatos esperando a que los recojan')
  })
})

describe('No lo recogieron: se queda en el taller', () => {
  it('cierra el aparato y lo pasa a Mis productos "En partes"', async () => {
    const n = await newNote({ items: [tv({ model: '32LB' })] })
    const [a] = n.items
    await t.req('POST', `/api/service-notes/${n.id}/items/${a.id}/ready`, { finalCost: 500 })
    const r = await t.req<{ productId: string; note: Note }>(
      'POST',
      `/api/service-notes/${n.id}/items/${a.id}/keep`,
      { reason: 'No contesta' }
    )
    expect(r.status).toBe(200)
    expect(r.data.note.items[0].status).toBe('abandoned')
    // No sale en "Entregados" ni en los pendientes
    expect(r.data.note.status).toBe('cancelled')
    const p = await t.req<{
      status: string
      purchasePrice: number
      partsQuantity: number
      parts: { origin: string; status: string }[]
    }>('GET', `/api/products/${r.data.productId}`)
    expect(p.data).toMatchObject({ status: 'scrapped', purchasePrice: 0, partsQuantity: 1 })
    expect(p.data.parts).toHaveLength(1)

    const again = await t.req<Err>('POST', `/api/service-notes/${n.id}/items/${a.id}/keep`, {})
    expect(again.data.error).toBe('Ese aparato ya se quedó en el taller')

    // Por error: "Regresar al taller" lo vuelve a poner pendiente
    const back = await t.req<Note>('PUT', `/api/service-notes/${n.id}/items/${a.id}`, {
      status: 'pending'
    })
    expect(back.data.items[0]).toMatchObject({ status: 'pending', abandonedAt: null })
  })

  it('sin pasarlo a Mis productos', async () => {
    const n = await newNote({ items: [tv()] })
    const r = await t.req<{ productId: string | null }>(
      'POST',
      `/api/service-notes/${n.id}/items/${n.items[0].id}/keep`,
      { toProducts: false }
    )
    expect(r.data.productId).toBeNull()
  })
})

describe('Configuración del encargado', () => {
  it('cambiarla pide el PIN; leerla no', async () => {
    await t.req('POST', '/api/admin/lock')
    expect((await t.req('GET', '/api/settings')).status).toBe(200)
    const denied = await t.req<Err>('PUT', '/api/settings', { reminderDays: 10 })
    expect(denied.data.code).toBe('ADMIN_REQUIRED')
    const tech = await t.req<Err>('POST', '/api/technicians', { name: 'Nuevo' })
    expect(tech.data.code).toBe('ADMIN_REQUIRED')
    expect((await t.req<Err>('GET', '/api/settings/audit')).data.code).toBe('ADMIN_REQUIRED')

    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    const ok = await t.req<{ reminderDays: number }>('PUT', '/api/settings', {
      reminderDays: 10,
      warrantyDays: 30
    })
    expect(ok.data.reminderDays).toBe(10)
    // En el historial solo lo que cambió (la garantía ya era de 30 días)
    const log = await t.req<{ action: string; summary: string }[]>('GET', '/api/settings/audit')
    expect(log.data.find((e) => e.action === 'settings')?.summary).toBe(
      'Cambió: días para recordar'
    )
  })
})

describe('Estadísticas con anticipos', () => {
  it('el anticipo entra el día que se deja y no se cuenta dos veces', async () => {
    const from = new Date(Date.now() - 60_000).toISOString()
    type S = { repairs: { collected: number; deposits: number; abandoned: number } }
    const before = (await t.req<S>('GET', `/api/stats?from=${encodeURIComponent(from)}`)).data
    const n = await newNote({ items: [tv()], deposit: 100 })
    let s = (await t.req<S>('GET', `/api/stats?from=${encodeURIComponent(from)}`)).data
    expect(s.repairs.deposits - before.repairs.deposits).toBe(100)
    expect(s.repairs.collected - before.repairs.collected).toBe(100)

    await t.req('POST', `/api/service-notes/${n.id}/items/${n.items[0].id}/ready`, {
      finalCost: 700
    })
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
    s = (await t.req<S>('GET', `/api/stats?from=${encodeURIComponent(from)}`)).data
    // 100 al dejarlo + 600 al entregar = 700
    expect(s.repairs.collected - before.repairs.collected).toBe(700)
  })
})
