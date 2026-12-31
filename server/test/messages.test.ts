import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { SendFailure } from '../src/services/whatsapp.service'
import { startTestServer, type TestServer } from './helpers'

/** Los avisos de WhatsApp: qué dicen, si de verdad salieron y qué hacer si no. */

interface Item {
  id: string
  status: string
  declined: boolean
  notifiedAt: string | null
  remindedAt: string | null
  reminderCount: number
  noticeMessageId: string | null
}
interface Message {
  id: string
  to: string
  phoneCountry: string
  message: string
  kind: string
  status: string
  errorMessage: string | null
  manual: boolean
  dismissedAt: string | null
  otherCountry: string | null
}
interface Note {
  id: string
  ticketNumber: string
  clientId: string
  contactCountry: string | null
  client: { phoneCountry: string }
  items: Item[]
  whatsappMessages: Message[]
}

let s: TestServer
let phone = 1_000
const nextPhone = (): string => `000000${++phone}`

beforeAll(async () => {
  s = await startTestServer()
  const { messageQueue } = await import('../src/services/message-queue')
  messageQueue.gapMs = 0
})
afterAll(() => s.close())
afterEach(async () => {
  vi.restoreAllMocks()
  // Lo que quedó en la cola es de otra prueba: no debe salir en la siguiente
  await s.exec(`UPDATE whatsapp_messages SET status = 'sent' WHERE status = 'pending'`)
})

async function newNote(
  items: object[] = [{}],
  extra: object = {}
): Promise<{ note: Note; url: string }> {
  const { status, data } = await s.req<Note>('POST', '/api/service-notes', {
    newClient: { name: 'Cliente Prueba', phone: nextPhone() },
    items: items.map((i) => ({ deviceType: 'Laptop', brand: 'HP', defect: 'No prende', ...i })),
    sendWhatsApp: false,
    ...extra
  })
  expect(status).toBe(201)
  return { note: data, url: `/api/service-notes/${data.id}` }
}
const load = async (url: string): Promise<Note> => (await s.req<Note>('GET', url)).data
const ready = (url: string, item: Item, body: object = {}): Promise<{ data: Note }> =>
  s.req<Note>('POST', `${url}/items/${item.id}/ready`, { sendWhatsApp: true, ...body })
const unrepairable = (url: string, item: Item, body: object = {}): Promise<{ data: Note }> =>
  s.req<Note>('PUT', `${url}/items/${item.id}`, {
    status: 'unrepairable',
    sendWhatsApp: true,
    ...body
  })
const failMessage = (id: string): Promise<void> =>
  s.exec(
    `UPDATE whatsapp_messages SET status = 'failed', error_message = 'Ese número no tiene WhatsApp' WHERE id = ?`,
    id
  )
const failedNotices = async (noteId: string): Promise<{ id: string; kind: string }[]> =>
  (
    await s.req<{ id: string; noteId: string; kind: string }[]>(
      'GET',
      '/api/service-notes/failed-notices'
    )
  ).data.filter((r) => r.noteId === noteId)

/** WhatsApp conectado de mentiras: nunca sale nada */
async function connect(result: SendFailure | null): Promise<{ sent: [string, string][] }> {
  const { whatsappService } = await import('../src/services/whatsapp.service')
  const sent: [string, string][] = []
  vi.spyOn(whatsappService, 'isConnected').mockReturnValue(true)
  vi.spyOn(whatsappService, 'send').mockImplementation(async (to, _message, country) => {
    sent.push([to, country])
    return result
  })
  return { sent }
}

describe('el precio que se le dice al cliente', () => {
  it('sin costo final no dice ninguno: la revisión no es el costo', async () => {
    const { note, url } = await newNote([{ estimatedCost: 150 }], { deposit: 300 })
    const { data } = await ready(url, note.items[0])
    const text = data.whatsappMessages[0].message
    expect(text).not.toMatch(/COSTO|TOTAL|RESTA|150/)
    expect(text).toContain('ANTICIPO: $300.00')
  })

  it('con costo final sí, y descuenta el anticipo', async () => {
    const { note, url } = await newNote([{ estimatedCost: 150 }], { deposit: 300 })
    const { data } = await ready(url, note.items[0], { finalCost: 850 })
    expect(data.whatsappMessages[0].message).toContain('COSTO: $850.00')
    expect(data.whatsappMessages[0].message).toContain('RESTA: $550.00')
  })

  it('el total solo sale si todos tienen precio', async () => {
    const { note, url } = await newNote([{}, {}])
    await ready(url, note.items[0], { finalCost: 500, sendWhatsApp: false })
    await ready(url, note.items[1], { sendWhatsApp: false })
    await s.req('POST', `${url}/notify`, {})
    const text = (await load(url)).whatsappMessages[0].message
    expect(text).toContain('COSTO: $500.00')
    expect(text).not.toContain('TOTAL')
  })

  it('por garantía dice que no cuesta', async () => {
    const { note, url } = await newNote()
    await ready(url, note.items[0], { finalCost: 500, sendWhatsApp: false })
    await s.req('POST', `${url}/deliver`, { sendWhatsApp: false })
    const { data: back } = await s.req<Note>('POST', `${url}/warranty`, { defect: 'Otra vez' })
    const { data } = await ready(`/api/service-notes/${back.id}`, back.items[0])
    expect(data.whatsappMessages[0].message).toContain('COSTO: Sin costo (garantía)')
  })
})

describe('lo que se regresa sin reparar', () => {
  it('no tuvo arreglo: avisa y dice la revisión', async () => {
    const { note, url } = await newNote()
    const { data } = await unrepairable(url, note.items[0], { estimatedCost: 150 })
    const [m] = data.whatsappMessages
    expect(m.kind).toBe('unrepaired')
    expect(m.message).toContain('no tuvo arreglo')
    expect(m.message).toContain('REVISIÓN: $150.00')
    expect(data.items[0]).toMatchObject({ declined: false, noticeMessageId: m.id })
    expect(data.items[0].notifiedAt).toBeTruthy()
  })

  it('el cliente no quiso: lo dice de otra forma, y al regresar al taller se borra', async () => {
    const { note, url } = await newNote()
    const { data } = await unrepairable(url, note.items[0], { declined: true })
    expect(data.items[0].declined).toBe(true)
    expect(data.whatsappMessages[0].kind).toBe('declined')
    expect(data.whatsappMessages[0].message).toContain('sin reparar, como quedamos')
    expect(data.whatsappMessages[0].message).not.toContain('REVISIÓN')

    const back = await s.req<Note>('PUT', `${url}/items/${note.items[0].id}`, { status: 'pending' })
    expect(back.data.items[0]).toMatchObject({ declined: false, notifiedAt: null })
  })

  it('"Avisar" manda uno de lo listo y otro de lo que va sin reparar', async () => {
    const { note, url } = await newNote([{}, {}])
    await ready(url, note.items[0], { finalCost: 500, sendWhatsApp: false })
    await unrepairable(url, note.items[1], { sendWhatsApp: false })
    await s.req('POST', `${url}/notify`, {})
    const { items, whatsappMessages } = await load(url)
    expect(whatsappMessages.map((m) => m.kind).sort()).toEqual(['ready', 'unrepaired'])
    expect(new Set(items.map((i) => i.noticeMessageId)).size).toBe(2)
  })

  it('el recordatorio y el de entregado también lo dicen', async () => {
    const { note, url } = await newNote()
    await unrepairable(url, note.items[0], { estimatedCost: 150 })
    await s.req('POST', `${url}/remind`, {})
    await s.req('POST', `${url}/deliver`, {})
    const byKind = Object.fromEntries(
      (await load(url)).whatsappMessages.map((m) => [m.kind, m.message])
    )
    expect(byKind.reminder).toContain('NO TUVO ARREGLO')
    expect(byKind.delivered).toContain('sin reparar')
  })
})

describe('avisos que no salieron', () => {
  it('salen en la lista hasta que se avisa de otra forma', async () => {
    const { note, url } = await newNote()
    const { data } = await ready(url, note.items[0], { finalCost: 500 })
    const id = data.whatsappMessages[0].id
    expect(await failedNotices(note.id)).toEqual([])
    await failMessage(id)
    expect(await failedNotices(note.id)).toMatchObject([{ id, kind: 'ready' }])
    const counts = await s.req<{ failedNotices: number }>('GET', '/api/service-notes/pending')
    expect(counts.data.failedNotices).toBeGreaterThan(0)

    await s.req('POST', `${url}/messages/${id}/dismiss`)
    expect(await failedNotices(note.id)).toEqual([])
  })

  it('el de recibido deja de importar cuando se manda otro; el del aparato, al llevárselo', async () => {
    const { note, url } = await newNote([{}], { sendWhatsApp: true })
    await failMessage(note.whatsappMessages[0].id)
    expect(await failedNotices(note.id)).toMatchObject([{ kind: 'received' }])

    const { data } = await ready(url, note.items[0], { finalCost: 500 })
    expect(await failedNotices(note.id)).toEqual([])
    await failMessage(data.whatsappMessages[0].id)
    expect(await failedNotices(note.id)).toMatchObject([{ kind: 'ready' }])
    await s.req('POST', `${url}/deliver`, { sendWhatsApp: false })
    expect(await failedNotices(note.id)).toEqual([])
  })

  it('los de antes de la 1.0.9 no se juntan de golpe', async () => {
    const { note } = await newNote([{}], { sendWhatsApp: true })
    await failMessage(note.whatsappMessages[0].id)
    await s.exec(
      'UPDATE whatsapp_messages SET kind = NULL WHERE id = ?',
      note.whatsappMessages[0].id
    )
    expect(await failedNotices(note.id)).toEqual([])
  })

  it('Reintentar va al número que la nota tiene ahora', async () => {
    const { note, url } = await newNote([{}], { sendWhatsApp: true })
    const id = note.whatsappMessages[0].id
    await failMessage(id)
    const other = nextPhone()
    await s.req('PUT', `${url}/contact`, { contactPhone: other, contactCountry: 'mx' })
    const { sent } = await connect(null)
    const { data } = await s.req<{ sent: boolean }>('POST', `${url}/messages/${id}/retry`)
    expect(data.sent).toBe(true)
    expect(sent).toEqual([[other, 'mx']])
  })

  it('si existe en el otro país, "Cambiar a +1" lo corrige en la nota y en la ficha', async () => {
    const { note, url } = await newNote([{}], { sendWhatsApp: true })
    const id = note.whatsappMessages[0].id
    const failure: SendFailure = { message: 'x', permanent: true, otherCountry: 'us' }
    await connect(failure)
    await s.req('POST', `${url}/messages/${id}/retry`)
    const failed = await load(url)
    expect(failed.whatsappMessages[0]).toMatchObject({ status: 'failed', otherCountry: 'us' })
    // Solo se avisa: nada cambia hasta que alguien lo decide
    expect(failed.client.phoneCountry).toBe('mx')

    const { sent } = await connect(null)
    await s.req('POST', `${url}/messages/${id}/switch-country`)
    const fixed = await load(url)
    expect(sent).toMatchObject([[expect.any(String), 'us']])
    expect(fixed).toMatchObject({ contactCountry: 'us', client: { phoneCountry: 'us' } })
    expect(fixed.whatsappMessages[0].status).toBe('sent')
  })

  it('no contestar no es definitivo: sigue en la cola', async () => {
    const { note, url } = await newNote([{}], { sendWhatsApp: true })
    const id = note.whatsappMessages[0].id
    await connect({ message: 'WhatsApp no contestó; se vuelve a intentar', permanent: false })
    const { data } = await s.req<{ status: string }>('POST', `${url}/messages/${id}/retry`)
    expect(data.status).toBe('pending')
  })

  it('el país de un número ya registrado se puede corregir desde la nota', async () => {
    const { note, url } = await newNote([{}], { sendWhatsApp: true })
    const { data } = await s.req<Note>('PUT', `${url}/contact`, {
      contactPhone: note.whatsappMessages[0].to,
      contactCountry: 'us'
    })
    expect(data).toMatchObject({ contactCountry: 'us', client: { phoneCountry: 'us' } })
  })
})

describe('mandarlo a mano', () => {
  it('al abrirlo sale de la cola, para que no llegue dos veces', async () => {
    const { note, url } = await newNote([{}], { sendWhatsApp: true })
    const id = note.whatsappMessages[0].id
    const { data } = await s.req<{ to: string; message: string }>(
      'POST',
      `${url}/messages/${id}/hold`
    )
    expect(data.message).toContain(note.ticketNumber)
    expect((await load(url)).whatsappMessages[0].status).toBe('failed')

    const done = await s.req<Note>('POST', `${url}/messages/${id}/confirm-manual`)
    expect(done.data.whatsappMessages[0]).toMatchObject({
      status: 'sent',
      manual: true,
      errorMessage: null
    })
    expect((await s.req('POST', `${url}/messages/${id}/hold`)).status).toBe(400)
  })

  it('ofrece los mensajes que tocan y guarda el que se mandó', async () => {
    const { note, url } = await newNote()
    await ready(url, note.items[0], { finalCost: 500, sendWhatsApp: false })
    const { data } = await s.req<{ texts: { kind: string; message: string }[] }>(
      'GET',
      `${url}/manual-texts`
    )
    expect(data.texts.map((t) => t.kind)).toEqual(['ready', 'reminder', 'received'])
    const saved = await s.req<Note>('POST', `${url}/messages/manual`, {
      kind: 'ready',
      message: `${data.texts[0].message}\nTraiga su cargador`
    })
    expect(saved.data.whatsappMessages[0]).toMatchObject({ manual: true, status: 'sent' })
    expect(saved.data.items[0].notifiedAt).toBeTruthy()
  })
})

describe('arrepentirse', () => {
  it('los avisos de listo esperan 10 segundos; el de recibido no', async () => {
    const { note, url } = await newNote([{}], { sendWhatsApp: true })
    await ready(url, note.items[0], { finalCost: 500 })
    await connect(null)
    const { messageQueue } = await import('../src/services/message-queue')
    messageQueue.kick()
    await vi.waitFor(async () => {
      const kinds = Object.fromEntries(
        (await load(url)).whatsappMessages.map((m) => [m.kind, m.status])
      )
      expect(kinds.received).toBe('sent')
      expect(kinds.ready).toBe('pending')
    }, 5000)
  })

  it('al regresarlo al taller, el aviso que no ha salido se cancela', async () => {
    const { note, url } = await newNote()
    await ready(url, note.items[0], { finalCost: 500 })
    const { data } = await s.req<Note>('PUT', `${url}/items/${note.items[0].id}`, {
      status: 'pending'
    })
    expect(data.whatsappMessages[0].status).toBe('failed')
    expect(data.whatsappMessages[0].dismissedAt).toBeTruthy()
    expect(data.items[0]).toMatchObject({ notifiedAt: null, noticeMessageId: null })
  })

  it('si el aviso era de dos y uno cambia, al otro le vuelve a faltar', async () => {
    const { note, url } = await newNote([{}, {}])
    for (const i of note.items) await ready(url, i, { finalCost: 500, sendWhatsApp: false })
    await s.req('POST', `${url}/notify`, {})
    await s.req('PUT', `${url}/items/${note.items[0].id}`, { status: 'pending' })
    expect((await load(url)).items[1]).toMatchObject({ notifiedAt: null, noticeMessageId: null })
  })
})
