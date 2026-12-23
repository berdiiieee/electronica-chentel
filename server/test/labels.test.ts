import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'
import { idCode, labelSchema } from '../src/lib/label-data'
import { labelPrice, laptopLines, ramText, storageText } from '../../src/main/label-text'
import { looksLikeComputer, specsFromText } from '../../src/renderer/src/lib/label-specs'

type Saved = { id: string; printedAt: string; label: Record<string, unknown> }
type Err = { error: string }

let t: TestServer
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

const save = (body: unknown): Promise<{ status: number; data: Saved[] }> =>
  t.req<Saved[]>('POST', '/api/labels', body)

describe('últimas etiquetas', () => {
  it('guarda lo que se imprimió, también la red y la contraseña de un hotspot', async () => {
    const r = await save({
      kind: 'hotspot',
      number: ' 0000001003 ',
      network: 'RED_PRUEBA',
      password: 'clave123'
    })
    expect(r.status).toBe(201)
    expect(r.data).toHaveLength(1)
    expect(r.data[0].label).toEqual({
      kind: 'hotspot',
      number: '0000001003',
      network: 'RED_PRUEBA',
      password: 'clave123'
    })
  })

  it('imprimir otra igual no la repite: pasa a ser la primera', async () => {
    await save({ kind: 'price', price: 350 })
    const again = await save({
      kind: 'hotspot',
      number: '0000001003',
      network: 'RED_PRUEBA',
      password: 'clave123'
    })
    expect(again.data.map((s) => s.label.kind)).toEqual(['hotspot', 'price'])
  })

  it('solo se quedan 5 y las demás se borran de la base', async () => {
    for (let i = 1; i <= 6; i++) await save({ kind: 'price', price: 100 + i })
    const list = (await t.req<Saved[]>('GET', '/api/labels')).data
    expect(list.map((s) => s.label.price)).toEqual([106, 105, 104, 103, 102])
    const [{ n }] = await t.sql<{ n: bigint }>('SELECT COUNT(*) AS n FROM saved_labels')
    expect(Number(n)).toBe(5)
    const [{ h }] = await t.sql<{ h: bigint }>(
      "SELECT COUNT(*) AS h FROM saved_labels WHERE data LIKE '%clave123%'"
    )
    expect(Number(h)).toBe(0)
  })

  it('se puede quitar una', async () => {
    const [first] = (await t.req<Saved[]>('GET', '/api/labels')).data
    const r = await t.req<Saved[]>('DELETE', `/api/labels/${first.id}`)
    expect(r.data).toHaveLength(4)
    expect(r.data.some((s) => s.id === first.id)).toBe(false)
  })

  it('una guardada que ya no se entiende no rompe la lista', async () => {
    await t.exec(
      "INSERT INTO saved_labels (id, kind, data, printed_at) VALUES ('rota', 'price', '{', 1)"
    )
    const r = await t.req<Saved[]>('GET', '/api/labels')
    expect(r.status).toBe(200)
    expect(r.data).toHaveLength(4)
  })
})

describe('qué es obligatorio', () => {
  it('solo lo que hace falta para que la etiqueta diga algo', async () => {
    const error = async (body: unknown): Promise<string> => {
      const r = await t.req<Err>('POST', '/api/labels', body)
      expect(r.status).toBe(400)
      return r.data.error
    }
    expect(await error({ kind: 'price', price: '' })).toBe('Escribe el precio')
    expect(await error({ kind: 'price', price: 0 })).toBe('Escribe el precio')
    expect(await error({ kind: 'laptop', model: '  ' })).toBe('Escribe al menos un dato')
    expect(await error({ kind: 'hotspot' })).toBe('Escribe al menos un dato')
    expect(await error({ kind: 'id', code: '' })).toBe('Escribe el ID')
    expect(await error({ kind: 'text', text: ' ' })).toBe('Escribe el texto de la etiqueta')
    expect(await error({ kind: 'text', text: 'a\nb\nc\nd' })).toBe('Máximo 3 renglones')
    expect(await error({ kind: 'otra' })).toBe('Tipo de etiqueta inválido')
    expect(await error({})).toBe('Tipo de etiqueta inválido')
  })

  it('con un solo dato basta', () => {
    for (const label of [
      { kind: 'laptop', ram: '8 GB' },
      { kind: 'laptop', price: '6500' },
      { kind: 'hotspot', network: 'RED' },
      { kind: 'id', code: '1012', date: '' }
    ])
      expect(labelSchema.safeParse(label).success, JSON.stringify(label)).toBe(true)
  })
})

describe('datos de laptop en Mis productos', () => {
  it('son opcionales, se guardan y se cambian sin tocar lo demás', async () => {
    const plain = await t.req<{ id: string; cpu: string | null }>('POST', '/api/products', {
      description: 'Laptop sin datos',
      purchasePrice: 500
    })
    expect(plain.status).toBe(201)
    expect(plain.data.cpu).toBeNull()

    type P = {
      shortName: string
      cpu: string
      ram: string
      storage: string
      os: string | null
      description: string
    }
    const full = await t.req<P>('PUT', `/api/products/${plain.data.id}`, {
      shortName: ' HP 15 ',
      cpu: 'Core i5',
      ram: '8 GB',
      storage: '256 GB SSD'
    })
    expect(full.data).toMatchObject({
      description: 'Laptop sin datos',
      shortName: 'HP 15',
      cpu: 'Core i5',
      ram: '8 GB',
      storage: '256 GB SSD',
      os: null
    })
    const renamed = await t.req<P>('PUT', `/api/products/${plain.data.id}`, {
      description: 'Laptop HP',
      cpu: ''
    })
    expect(renamed.data).toMatchObject({ description: 'Laptop HP', cpu: null, ram: '8 GB' })
  })
})

describe('cómo se escribe en la etiqueta', () => {
  it('precio: con coma de miles y centavos solo si hay', () => {
    expect(labelPrice(6500)).toBe('$6,500')
    expect(labelPrice(350.5)).toBe('$350.50')
  })
  it('RAM y disco: completa lo que falta y respeta lo que ya dice', () => {
    expect(ramText('8')).toBe('8 GB RAM')
    expect(ramText('16 GB DDR4')).toBe('16 GB DDR4')
    expect(storageText('256')).toBe('256 GB SSD')
    expect(storageText('1')).toBe('1 TB SSD')
    expect(storageText('500 GB HDD')).toBe('500 GB HDD')
  })
  it('ID: el número solo es el de una nota', () => {
    expect(idCode('1012')).toBe('ID-1012')
    expect(idCode('1012a')).toBe('ID-1012-A')
    expect(idCode('1012-b')).toBe('ID-1012-B')
    expect(idCode('ID-1012')).toBe('ID-1012')
    expect(idCode('CARGADOR 3')).toBe('CARGADOR 3')
  })
  it('laptop: los datos vacíos no dejan renglón', () => {
    const base = { kind: 'laptop' as const, model: 'HP', price: 1, cpu: null, os: null }
    expect(laptopLines({ ...base, ram: '8 GB', storage: '256 GB' })).toEqual([
      '8 GB RAM · 256 GB SSD'
    ])
    expect(laptopLines({ ...base, ram: null, storage: null })).toEqual([])
  })
})

describe('datos propuestos a partir de la descripción del producto', () => {
  it.each([
    ['Laptop HP Pavilion i5, 8 GB', ['HP Pavilion', 'i5', '8 GB', '', '']],
    [
      'Laptop Dell Latitude Core i5 11va gen 8 GB RAM 256 GB SSD Windows 11',
      ['Dell Latitude', 'Core i5 11va gen', '8 GB', '256 GB', 'Windows 11']
    ],
    [
      'Lenovo RAM 16GB SSD 512GB Ryzen 5 win 10 pro',
      ['Lenovo', 'Ryzen 5', '16 GB', '512 GB', 'Windows 10 Pro']
    ],
    [
      'PC Dell Optiplex i7-8700 con disco de 1 TB',
      ['PC Dell Optiplex', 'i7-8700', '', '1 TB HDD', '']
    ],
    ['Cargador universal', ['Cargador universal', '', '', '', '']]
  ])('%s', (text, [shortName, cpu, ram, storage, os]) => {
    expect(specsFromText(text)).toEqual({ shortName, cpu, ram, storage, os })
  })

  it('distingue una computadora de sus accesorios', () => {
    const is = (description: string): boolean => looksLikeComputer({ description })
    expect(is('Laptop HP')).toBe(true)
    expect(is('HP Pavilion i5')).toBe(true)
    expect(is('Cargador para laptop')).toBe(false)
    expect(is('Hotspot Telcel')).toBe(false)
    expect(looksLikeComputer({ description: 'HP', ram: '8 GB' })).toBe(true)
  })
})
