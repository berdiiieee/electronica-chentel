import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

type Item = {
  id: string
  letter: string
  status: string
  deviceType: string | null
  finalCost: number | null
  deliveredAt: string | null
  warranty: object | null
}
type Note = { id: string; ticketNumber: string; status: string; date?: string; items: Item[] }
type Page = { notes: Note[]; nextCursor: string | null }
type Client = { id: string; name: string; phone: string }

let t: TestServer
let client: Client

async function newNote(overrides: Record<string, unknown> = {}): Promise<Note> {
  const { items, sendWhatsApp, ...item } = overrides
  const r = await t.req<Note>('POST', '/api/service-notes', {
    clientId: client.id,
    items: items ?? [{ deviceType: 'tele', brand: 'LG', defect: 'No enciende', ...item }],
    sendWhatsApp: sendWhatsApp ?? false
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

    const list = await t.req<Page>('GET', '/api/service-notes?sortOrder=desc')
    expect(list.data.notes.slice(0, 3).map((n) => n.ticketNumber)).toEqual([
      'ID-10002',
      'ID-10000',
      'ID-9999'
    ])
  })

  it('resuelve sinónimos del aparato ("tele" → TV / Television)', async () => {
    const n = await newNote({ deviceType: 'TELE' })
    const full = await t.req<Note>('GET', `/api/service-notes/${n.id}`)
    expect(full.data.items[0].deviceType).toBe('TV / Television')
  })
})

describe('papelera', () => {
  it('lo borrado no aparece en la lista y se puede recuperar', async () => {
    const n = await newNote({ brand: 'Papelera' })
    await t.req('DELETE', `/api/service-notes/${n.id}`)

    const list = await t.req<Page>('GET', '/api/service-notes')
    expect(list.data.notes.find((x) => x.id === n.id)).toBeUndefined()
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
    const r = await t.req('PUT', `/api/service-notes/${n.id}/items/${n.items[0].id}`, {
      status: 'delivered'
    })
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
    const full = await t.req<Note>('GET', `/api/service-notes/${n.id}`)
    expect(full.data.status).toBe('delivered')
    expect(full.data.items[0].finalCost).toBe(350.5)
    expect(full.data.items[0].warranty).toBeTruthy()
    expect((await t.req('POST', `/api/service-notes/${n.id}/deliver`, {})).status).toBe(400)
  })

  it('si algo falla a la mitad, no queda nada a medias', async () => {
    const n = await newNote()
    // Falla simulada: la base rechaza marcar como entregado (después de crear la garantía)
    await t.exec(`CREATE TRIGGER falla_simulada BEFORE UPDATE OF status ON note_items
             WHEN NEW.status = 'delivered' BEGIN SELECT RAISE(ABORT, 'falla simulada'); END`)
    const r = await t.req('POST', `/api/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
    await t.exec('DROP TRIGGER falla_simulada')

    expect(r.status).toBeGreaterThanOrEqual(400)
    const [w] = await t.sql<{ c: number | bigint }>(
      'SELECT COUNT(*) AS c FROM warranties WHERE note_item_id = ?',
      n.items[0].id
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

describe('varios aparatos en una nota', () => {
  const two = [
    { deviceType: 'celular', brand: 'Apple', defect: 'Batería' },
    { deviceType: 'laptop', brand: 'HP', defect: 'No enciende' }
  ]

  it('dice de qué aparato es el error', async () => {
    const r = await t.req<{ error: string }>('POST', '/api/service-notes', {
      clientId: client.id,
      items: [two[0], { deviceType: 'laptop', brand: 'HP', defect: '' }],
      sendWhatsApp: false
    })
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('Aparato B: falta la falla')
    const none = await t.req<{ error: string }>('POST', '/api/service-notes', {
      clientId: client.id,
      items: []
    })
    expect(none.data.error).toBe('Agrega al menos un aparato')
  })

  it('un folio con aparatos A y B; se busca por 1012-B o 1012b', async () => {
    const n = await newNote({ items: two })
    expect(n.items.map((i) => i.letter)).toEqual(['A', 'B'])
    const digits = n.ticketNumber.replace(/\D/g, '')
    for (const q of [`${digits}-B`, `${digits}b`, `ID-${digits}-b`]) {
      const r = await t.req<Page>('GET', `/api/service-notes?q=${encodeURIComponent(q)}`)
      expect(r.data.notes.map((x) => x.id)).toContain(n.id)
    }
    // Un cliente cuyo teléfono contiene esos números no sale al buscar el código
    const other = await t.req<Client>('POST', '/api/clients', {
      name: 'Teléfono parecido',
      phone: `00000${digits.padStart(5, '0')}`.slice(-10)
    })
    await t.req('POST', '/api/service-notes', {
      clientId: other.data.id,
      items: [{ deviceType: 'tele', brand: 'LG', defect: 'x' }],
      sendWhatsApp: false
    })
    const byCode = await t.req<Page>('GET', `/api/service-notes?q=${digits}-b`)
    expect(byCode.data.notes.map((x) => x.id)).toEqual([n.id])
  })

  it('entregar uno de dos: la nota sigue en taller; al entregar el otro pasa a Entregados', async () => {
    const n = await newNote({ items: two })
    const [a] = n.items
    const ready = await t.req<Note>('POST', `/api/service-notes/${n.id}/items/${a.id}/ready`, {
      workNotes: 'Cambio de batería',
      finalCost: 900
    })
    expect(ready.status).toBe(200)
    expect(ready.data.status).toBe('pending') // B sigue en reparación

    const d1 = await t.req<{ status: string; delivered: { code: string }[] }>(
      'POST',
      `/api/service-notes/${n.id}/deliver`,
      { itemIds: [a.id], sendWhatsApp: false }
    )
    expect(d1.status).toBe(200)
    expect(d1.data.status).toBe('pending')
    expect(d1.data.delivered[0].code).toBe(`${n.ticketNumber}-A`)

    // Sin decir cuál, entrega los que estén listos (B todavía no)
    const nothing = await t.req('POST', `/api/service-notes/${n.id}/deliver`, {
      sendWhatsApp: false
    })
    expect(nothing.status).toBe(200) // B es el único que queda: se entrega
    const full = await t.req<Note>('GET', `/api/service-notes/${n.id}`)
    expect(full.data.status).toBe('delivered')
    expect(full.data.items.every((i) => i.warranty)).toBe(true)

    const audit = await t.sql<{ summary: string }>(
      "SELECT summary FROM audit_log WHERE entity_id = ? AND action = 'deliver' ORDER BY created_at",
      n.id
    )
    expect(audit[0].summary).toContain(`Entregó ${n.ticketNumber}-A`)
  })

  it('con dos listos y sin decir cuál, se entregan los dos; con dos en taller, hay que elegir', async () => {
    const n = await newNote({ items: two })
    const r = await t.req<{ error: string }>('POST', `/api/service-notes/${n.id}/deliver`, {
      sendWhatsApp: false
    })
    expect(r.status).toBe(400)
    expect(r.data.error).toContain('Elige')
    for (const it of n.items)
      await t.req('POST', `/api/service-notes/${n.id}/items/${it.id}/ready`, {})
    const listed = await t.req<Page>('GET', '/api/service-notes?status=completed')
    expect(listed.data.notes.map((x) => x.id)).toContain(n.id)
    const ok = await t.req<{ delivered: unknown[] }>('POST', `/api/service-notes/${n.id}/deliver`, {
      sendWhatsApp: false
    })
    expect(ok.data.delivered).toHaveLength(2)
  })

  it('"no tiene arreglo" espera al cliente y al devolverlo no da garantía', async () => {
    const n = await newNote()
    const item = n.items[0]
    const r = await t.req<Note>('PUT', `/api/service-notes/${n.id}/items/${item.id}`, {
      status: 'unrepairable'
    })
    expect(r.data.status).toBe('completed') // en "Listos para entregar"
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
    const full = await t.req<Note>('GET', `/api/service-notes/${n.id}`)
    expect(full.data.status).toBe('delivered')
    expect(full.data.items[0].status).toBe('unrepairable')
    expect(full.data.items[0].deliveredAt).toBeTruthy()
    expect(full.data.items[0].warranty).toBeNull()
  })

  it('no se agregan aparatos a una nota hecha; sí se quita uno no entregado', async () => {
    const n = await newNote({ items: two })
    const add = await t.req('POST', `/api/service-notes/${n.id}/items`, {
      deviceType: 'control',
      defect: 'Drift'
    })
    expect(add.status).toBe(404)
    const b = n.items[1]
    const removed = await t.req<Note>('DELETE', `/api/service-notes/${n.id}/items/${b.id}`)
    expect(removed.data.items).toHaveLength(1)
    const last = await t.req<{ error: string }>(
      'DELETE',
      `/api/service-notes/${n.id}/items/${n.items[0].id}`
    )
    expect(last.status).toBe(400)
    expect(last.data.error).toContain('Papelera')
  })

  it('garantía por aparato: nota nueva ligada al aparato original', async () => {
    const n = await newNote({ items: two })
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, {
      itemIds: [n.items[1].id],
      sendWhatsApp: false
    })
    const noItem = await t.req<{ error: string }>('POST', `/api/service-notes/${n.id}/warranty`, {
      defect: 'Volvió a fallar'
    })
    expect(noItem.data.error).toContain('Elige')
    const notDelivered = await t.req('POST', `/api/service-notes/${n.id}/warranty`, {
      itemId: n.items[0].id,
      defect: 'Volvió a fallar'
    })
    expect(notDelivered.status).toBe(400)

    const w = await t.req<
      Note & { originalNoteId: string; items: { notes: string; rework: boolean }[] }
    >('POST', `/api/service-notes/${n.id}/warranty`, {
      itemId: n.items[1].id,
      defect: 'Volvió a fallar'
    })
    expect(w.status).toBe(201)
    expect(w.data.originalNoteId).toBe(n.id)
    expect(w.data.items[0].rework).toBe(true)
    expect(w.data.items[0].notes).toContain(`${n.ticketNumber}-B`)
  })

  it('"Cargar más" trae las siguientes sin repetir', async () => {
    const first = await t.req<Page>('GET', '/api/service-notes?limit=3')
    expect(first.data.notes).toHaveLength(3)
    expect(first.data.nextCursor).toBeTruthy()
    const second = await t.req<Page>(
      'GET',
      `/api/service-notes?limit=3&cursor=${encodeURIComponent(first.data.nextCursor!)}`
    )
    const ids = new Set(first.data.notes.map((n) => n.id))
    expect(second.data.notes.length).toBeGreaterThan(0)
    expect(second.data.notes.some((n) => ids.has(n.id))).toBe(false)
  })

  it('"+90 días": lo que lleva más de 90 días sin entregar va aparte', async () => {
    type Counts = Record<'pending' | 'completed' | 'delivered' | 'old' | 'total', number>
    const before = (await t.req<Counts>('GET', '/api/service-notes/counts')).data
    const old = await newNote({ brand: 'Olvidada' })
    const recent = await newNote({ brand: 'Reciente' })
    const longAgo = Date.now() - 91 * 24 * 60 * 60 * 1000
    await t.exec('UPDATE service_notes SET date = ? WHERE id = ?', longAgo, old.id)

    const after = (await t.req<Counts>('GET', '/api/service-notes/counts')).data
    expect(after.old).toBe(before.old + 1)
    expect(after.pending).toBe(before.pending + 1)
    expect(after.total).toBe(before.total + 2)

    const ids = async (qs: string): Promise<string[]> =>
      (await t.req<Page>('GET', `/api/service-notes?limit=500&${qs}`)).data.notes.map((n) => n.id)
    const oldTab = await ids('age=old')
    expect(oldTab).toContain(old.id)
    expect(oldTab).not.toContain(recent.id)
    const inShop = await ids('status=pending&age=recent')
    expect(inShop).toContain(recent.id)
    expect(inShop).not.toContain(old.id)
    // "Todas" sigue teniendo las dos
    const all = await ids('')
    expect(all).toEqual(expect.arrayContaining([old.id, recent.id]))
  })

  it('recargar "hasta" la última cargada no pierde nada aunque lleguen notas nuevas', async () => {
    const first = await t.req<Page>('GET', '/api/service-notes?limit=3')
    const last = first.data.notes[2]
    const through = `${new Date(last.date as unknown as string).getTime()}_${last.id}`
    await newNote({ brand: 'Nueva en vivo' })
    const again = await t.req<Page>(
      'GET',
      `/api/service-notes?limit=3&through=${encodeURIComponent(through)}`
    )
    expect(again.data.notes).toHaveLength(4)
    expect(again.data.notes[3].id).toBe(last.id)
    expect(again.data.nextCursor).toBeTruthy()
  })

  it('un solo WhatsApp de recibido que nombra los dos aparatos', async () => {
    const n = await newNote({ items: two, sendWhatsApp: true })
    await new Promise((r) => setTimeout(r, 300))
    const full = await t.req<{ whatsappMessages: { message: string }[] }>(
      'GET',
      `/api/service-notes/${n.id}`
    )
    expect(full.data.whatsappMessages).toHaveLength(1)
    const msg = full.data.whatsappMessages[0].message
    expect(msg).toContain(`APARATO ${n.ticketNumber}-A: Smartphone Apple`)
    expect(msg).toContain(`APARATO ${n.ticketNumber}-B: Laptop HP`)
    expect(msg).toContain('FALLA: No enciende')
  })

  it('el aviso de "listo" con varios aparatos va un bloque por aparato', async () => {
    const n = await newNote({ items: two })
    for (const [i, it] of n.items.entries()) {
      await t.req('POST', `/api/service-notes/${n.id}/items/${it.id}/ready`, {
        workNotes: i === 0 ? 'Cambio de batería' : 'Cambio de fuente',
        finalCost: i === 0 ? 850 : 1200,
        sendWhatsApp: false
      })
    }
    const r = await t.req<{ messageId: string }>('POST', `/api/service-notes/${n.id}/notify`, {})
    expect(r.status).toBe(200)
    await new Promise((res) => setTimeout(res, 300))
    const full = await t.req<{ whatsappMessages: { message: string }[] }>(
      'GET',
      `/api/service-notes/${n.id}`
    )
    const msg = full.data.whatsappMessages[0].message
    expect(msg).toContain(
      `APARATO ${n.ticketNumber}-A: Smartphone Apple\nFALLA: Batería\nTRABAJO: Cambio de batería\nCOSTO: $850.00`
    )
    expect(msg).toContain(
      `APARATO ${n.ticketNumber}-B: Laptop HP\nFALLA: No enciende\nTRABAJO: Cambio de fuente\nCOSTO: $1,200.00`
    )
    expect(msg).toContain('TOTAL: $2,050.00')
  })

  it('al entregar: renglón por aparato si se lleva algunos, una línea si se lleva todo', async () => {
    type Full = { whatsappMessages: { message: string }[] }
    const messages = async (id: string): Promise<string[]> => {
      await new Promise((r) => setTimeout(r, 300))
      const full = await t.req<Full>('GET', `/api/service-notes/${id}`)
      return full.data.whatsappMessages.map((m) => m.message)
    }
    // Uno y luego el otro: cada aviso nombra el aparato entregado
    const n = await newNote({ items: two })
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, {
      itemIds: [n.items[0].id],
      sendWhatsApp: true
    })
    await t.req('POST', `/api/service-notes/${n.id}/deliver`, {
      itemIds: [n.items[1].id],
      sendWhatsApp: true
    })
    const each = await messages(n.id)
    expect(
      each.some((m) => m.includes(`Se entregó:\nAPARATO ${n.ticketNumber}-A: Smartphone Apple`))
    ).toBe(true)
    expect(
      each.some((m) => m.includes(`Se entregó:\nAPARATO ${n.ticketNumber}-B: Laptop HP`))
    ).toBe(true)

    // Todo junto ("Entregar todo"): una sola línea
    const both = await newNote({ items: two })
    await t.req('POST', `/api/service-notes/${both.id}/deliver`, {
      itemIds: both.items.map((i) => i.id),
      sendWhatsApp: true
    })
    const all = await messages(both.id)
    expect(all).toHaveLength(1)
    expect(all[0]).toContain('Se entregaron tus 2 equipos.')
    expect(all[0]).not.toContain('APARATO')

    // Nota de un solo aparato
    const one = await newNote()
    await t.req('POST', `/api/service-notes/${one.id}/deliver`, { sendWhatsApp: true })
    const single = await messages(one.id)
    expect(single[0]).toContain('Tu TV / Television LG fue entregado.')
  })

  it('una plantilla de fábrica vieja guardada se cambia por la nueva', async () => {
    const old = [
      'Tu {aparato} con falla: "{falla}" ya está listo para su recolección.',
      'Trabajo realizado: {trabajo}',
      'Costo: {costo}',
      'Te esperamos!',
      'Horario: {horario}.'
    ].join('\n')
    await t.exec(
      "INSERT INTO settings (key, value, updated_at) VALUES ('templateReady', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      JSON.stringify(old)
    )
    const s = await t.req<{ templateReady: string }>('GET', '/api/settings')
    expect(s.data.templateReady).toContain('{listos}')
    // Una editada a mano se respeta
    await t.exec(
      "UPDATE settings SET value = ? WHERE key = 'templateReady'",
      JSON.stringify('Listo {folio}')
    )
    const custom = await t.req<{ templateReady: string }>('GET', '/api/settings')
    expect(custom.data.templateReady).toBe('Listo {folio}')
    await t.exec("DELETE FROM settings WHERE key = 'templateReady'")
  })

  it('reintentar un WhatsApp que falló lo regresa a la cola', async () => {
    const n = await newNote({ sendWhatsApp: true })
    await new Promise((r) => setTimeout(r, 300))
    const [m] = await t.sql<{ id: string }>(
      'SELECT id FROM whatsapp_messages WHERE service_note_id = ?',
      n.id
    )
    await t.exec("UPDATE whatsapp_messages SET status = 'failed', attempts = 5 WHERE id = ?", m.id)
    const r = await t.req<{ status: string }>(
      'POST',
      `/api/service-notes/${n.id}/messages/${m.id}/retry`
    )
    expect(r.status).toBe(200)
    expect(r.data.status).toBe('pending') // sin WhatsApp conectado queda en espera
    const [row] = await t.sql<{ status: string; attempts: number | bigint }>(
      'SELECT status, attempts FROM whatsapp_messages WHERE id = ?',
      m.id
    )
    expect(row.status).toBe('pending')
    expect(Number(row.attempts)).toBe(0)
  })
})

describe('versión', () => {
  it('/health dice la versión y el esquema', async () => {
    const r = await t.req<{ version: string; schema: string }>(
      'GET',
      '/api/health',
      undefined,
      null
    )
    expect(r.data.version).toBeTruthy()
    expect(r.data.schema).toBeTruthy()
  })
})

describe('ficha del cliente', () => {
  it('lista con cuántas notas tiene y su última visita; ficha y sus notas', async () => {
    const list = await t.req<{ id: string; noteCount: number; lastVisit: string | null }[]>(
      'GET',
      '/api/clients?withStats=true&q=ramon'
    )
    const me = list.data.find((c) => c.id === client.id)
    expect(me?.noteCount).toBeGreaterThan(0)
    expect(me?.lastVisit).toBeTruthy()
    // Sin búsqueda: todos, con cuántos tiene en el taller y su último aparato
    const all = await t.req<
      {
        id: string
        inShop: number
        lastItem: { deviceType: string | null; brand: string } | null
      }[]
    >('GET', '/api/clients?withStats=true')
    const mine = all.data.find((c) => c.id === client.id)
    expect(mine?.inShop).toBeGreaterThan(0)
    expect(mine?.lastItem?.brand).toBeTruthy()

    const one = await t.req<{ name: string; noteCount: number }>('GET', `/api/clients/${client.id}`)
    expect(one.data.name).toBe('Ramón Pérez')
    expect(one.data.noteCount).toBe(me?.noteCount)

    const notes = await t.req<Page>('GET', `/api/service-notes?clientId=${client.id}&limit=500`)
    expect(notes.data.notes.length).toBe(me?.noteCount)
    expect((await t.req('GET', '/api/clients/no-existe')).status).toBe(404)
  })
})
