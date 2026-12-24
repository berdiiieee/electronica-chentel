import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

/** Clic derecho en una lista de sugerencias → "Quitar de la lista" */

interface Suggestions {
  brands: string[]
  defects: string[]
  accessories: string[]
  hidden: { brands: string[]; defects: string[]; accessories: string[] }
}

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

async function newNote(item: Record<string, unknown>): Promise<{ id: string }> {
  phoneSeq += 1
  const c = await t.req<{ id: string }>('POST', '/api/clients', {
    name: `Cliente ${phoneSeq}`,
    phone: `00000050${String(phoneSeq).padStart(2, '0')}`
  })
  const r = await t.req<{ id: string }>('POST', '/api/service-notes', {
    clientId: c.data.id,
    items: [{ deviceType: 'TV / Television', brand: 'LG', defect: 'No enciende', ...item }],
    sendWhatsApp: false
  })
  expect(r.status).toBe(201)
  return r.data
}

const suggestions = async (device: string): Promise<Suggestions> =>
  (await t.req<Suggestions>('GET', `/api/device-types/${encodeURIComponent(device)}/suggestions`))
    .data

const setHidden = (body: Record<string, unknown>): Promise<{ status: number; data: unknown }> =>
  t.req('PUT', '/api/suggestions/hidden', { hidden: true, ...body })

describe('Quitar algo de una lista de sugerencias', () => {
  it('una marca mal escrita se quita, la nota no cambia y no regresa al escribirla otra vez', async () => {
    const note = await newNote({ brand: 'JVC 60' })
    expect((await suggestions('tele')).brands).toContain('JVC 60')

    // Con el sinónimo o con el nombre del aparato es la misma lista
    expect((await setHidden({ list: 'brand', device: 'tele', name: 'JVC 60' })).status).toBe(200)
    let tv = await suggestions('TV / Television')
    expect(tv.brands).not.toContain('JVC 60')
    expect(tv.brands).toContain('LG')
    expect(tv.hidden.brands).toEqual(['JVC 60'])

    const saved = await t.req<{ items: { brand: string }[] }>(
      'GET',
      `/api/service-notes/${note.id}`
    )
    expect(saved.data.items[0].brand).toBe('JVC 60')

    await newNote({ brand: 'jvc 60' })
    tv = await suggestions('TV / Television')
    expect(tv.brands.map((b) => b.toLowerCase())).not.toContain('jvc 60')

    // "Deshacer": regresa a su lugar
    await setHidden({ list: 'brand', device: 'TV / Television', name: 'Jvc  60', hidden: false })
    tv = await suggestions('TV / Television')
    expect(tv.brands).toContain('JVC 60')
    expect(tv.hidden.brands).toEqual([])
  })

  it('también las de fábrica, y solo en la lista de ese aparato', async () => {
    expect((await suggestions('Smartphone')).brands).toContain('Samsung')
    await setHidden({ list: 'brand', device: 'Smartphone', name: 'Samsung' })
    expect((await suggestions('Smartphone')).brands).not.toContain('Samsung')
    expect((await suggestions('TV / Television')).brands).toContain('Samsung')
  })

  it('fallas y lo que dejan con el aparato', async () => {
    const before = await suggestions('Laptop')
    await setHidden({ list: 'defect', device: 'Laptop', name: before.defects[0] })
    await setHidden({ list: 'accessory', device: 'Laptop', name: before.accessories[0] })
    const after = await suggestions('Laptop')
    expect(after.defects).toEqual(before.defects.slice(1))
    expect(after.accessories).toEqual(before.accessories.slice(1))
    expect(after.hidden).toEqual({
      brands: [],
      defects: [before.defects[0]],
      accessories: [before.accessories[0]]
    })
  })

  it('lo que dejan se puede quitar aunque el aparato no esté en el catálogo', async () => {
    await setHidden({ list: 'accessory', device: 'Licuadora vieja', name: 'Cargador' })
    expect((await suggestions('licuadora  VIEJA')).accessories).not.toContain('Cargador')
    expect((await suggestions('Otra cosa')).accessories).toContain('Cargador')
  })

  it('un aparato quitado ya no se sugiere, pero al escribirlo se sigue reconociendo', async () => {
    await newNote({ deviceType: 'Telvision', brand: 'LG' })
    const names = async (): Promise<Map<string, boolean>> => {
      const r = await t.req<{ name: string; hidden: boolean }[]>('GET', '/api/device-types')
      return new Map(r.data.map((d) => [d.name, d.hidden]))
    }
    expect((await names()).get('Telvision')).toBe(false)
    await setHidden({ list: 'device', name: 'telvision' })
    expect((await names()).get('Telvision')).toBe(true)
    expect((await names()).get('TV / Television')).toBe(false)
    const note = await newNote({ deviceType: 'telvision' })
    const saved = await t.req<{ items: { deviceType: string }[] }>(
      'GET',
      `/api/service-notes/${note.id}`
    )
    expect(saved.data.items[0].deviceType).toBe('Telvision')
  })

  it('las de Etiquetas son una sola para todos', async () => {
    await setHidden({ list: 'model', name: 'Sony VAIO' })
    await setHidden({ list: 'cpu', name: 'Intel Pentium' })
    const { data } = await t.req<{ list: string; name: string }[]>('GET', '/api/suggestions/hidden')
    expect(data).toContainEqual({ list: 'model', name: 'Sony VAIO' })
    expect(data).toContainEqual({ list: 'cpu', name: 'Intel Pentium' })
    // Lo quitado de las listas de un aparato no viene aquí
    expect(data.some((h) => h.list === 'brand')).toBe(false)
  })

  it('queda en el historial, una sola vez', async () => {
    const body = { list: 'brand', device: 'tele', name: 'Marca Rara' }
    await setHidden(body)
    await setHidden(body)
    await setHidden({ ...body, hidden: false })
    await setHidden({ ...body, hidden: false })
    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    const { data } = await t.req<{ action: string; summary: string }[]>(
      'GET',
      '/api/settings/audit'
    )
    const mine = data.filter((e) => e.summary.includes('Marca Rara'))
    expect(mine.map((e) => [e.action, e.summary])).toEqual([
      ['list-show', '“Marca Rara” a las marcas de TV / Television'],
      ['list-hide', '“Marca Rara” de las marcas de TV / Television']
    ])
  })

  it('dice qué falta', async () => {
    expect((await setHidden({ list: 'brand', name: 'LG' })).status).toBe(400)
    expect((await setHidden({ list: 'brand', device: 'tele', name: '  ' })).status).toBe(400)
    expect((await setHidden({ list: 'clientes', name: 'LG' })).status).toBe(400)
  })
})
