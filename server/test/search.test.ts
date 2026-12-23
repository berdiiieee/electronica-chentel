import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'
import * as server from '../src/lib/text'
import * as screen from '../../src/renderer/src/lib/match'
import { parseNoteCode } from '../src/lib/note-status'

/** Buscadores y listas para elegir: lo mejor primero y que se sepa cuántos hay. */

describe('qué tan bien coincide', () => {
  const NAMES = [
    'Evangelina Soto',
    'Ángeles Cano',
    'José Ángel Zubiri',
    'Ángel Eduardo López',
    'Ramón Pérez'
  ]

  it('primero la palabra completa, luego la que así empieza y al final la que la trae en medio', () => {
    expect(screen.bestMatches(NAMES, 'angel', (n) => n)).toEqual([
      'Ángel Eduardo López',
      'José Ángel Zubiri',
      'Ángeles Cano',
      'Evangelina Soto'
    ])
  })

  it('lo que es justo lo escrito va antes que nada', () => {
    const find = (q: string): string => screen.bestMatches([...NAMES, 'Ángel'], q, (n) => n)[0]
    expect(find('angel')).toBe('Ángel')
    expect(find('ángel eduardo lópez')).toBe('Ángel Eduardo López')
  })

  it('las palabras van en cualquier orden, sin importar acentos', () => {
    const find = (q: string): string[] => screen.bestMatches(NAMES, q, (n) => n)
    expect(find('lopez ANGEL')).toEqual(['Ángel Eduardo López'])
    expect(find('ángel  zub')).toEqual(['José Ángel Zubiri'])
    expect(find('López, Ángel')).toEqual(['Ángel Eduardo López'])
    expect(find('angel zzz')).toEqual([])
    expect(find('  ')).toEqual(NAMES)
  })

  it('entre iguales respeta el orden en que venían (las marcas llegan por las más usadas)', () => {
    const brands = ['Hisense', 'Sony', 'Samsung', 'Panasonic', 'Sharp']
    expect(screen.bestMatches(brands, 's', (b) => b)).toEqual([
      'Sony',
      'Samsung',
      'Sharp',
      'Hisense',
      'Panasonic'
    ])
  })

  it('el servidor y la pantalla ordenan igual', () => {
    const texts = [
      ...NAMES,
      'Ángel',
      'TV / Television',
      'Laptop HP Pavilion i5',
      'Cargador (nuevo)',
      ''
    ]
    for (const q of ['angel', 'ang', 'a', 'tele', 'hp i5', 'i5 hp', 'nuevo', '/', ''])
      for (const text of texts)
        expect(server.matchRank(text, server.searchWords(q)), `“${q}” en “${text}”`).toBe(
          screen.matchRank(text, screen.searchWords(q))
        )
  })
})

describe('el ID como se escribe a mano', () => {
  it.each([
    ['1012', 1012, null],
    ['ID-1012', 1012, null],
    ['id 1012 b', 1012, 'B'],
    ['1012-a', 1012, 'A'],
    ['ID-0021', 21, null]
  ])('%s', (text, seq, letter) => {
    expect(parseNoteCode(text)).toEqual({ seq, letter })
  })
  it.each(['', 'ID', 'CARGADOR 3', '1012-AB', '0000001234'])('“%s” no es de una nota', (text) => {
    expect(parseNoteCode(text)).toBeNull()
  })
})

describe('elegir cliente en Nueva nota', () => {
  let t: TestServer
  interface Found {
    total: number
    clients: { id: string; name: string; phone: string; serviceNotes: { id: string }[] }[]
  }
  const ids = new Map<string, string>()
  const add = async (name: string, phone: string): Promise<void> => {
    const r = await t.req<{ id: string }>('POST', '/api/clients', { name, phone })
    expect(r.status).toBe(201)
    ids.set(name, r.data.id)
  }
  const search = async (q: string, limit?: number): Promise<Found> => {
    const r = await t.req<Found>(
      'GET',
      `/api/clients/search?q=${encodeURIComponent(q)}${limit ? `&limit=${limit}` : ''}`
    )
    expect(r.status).toBe(200)
    return r.data
  }
  const names = (f: Found): string[] => f.clients.map((c) => c.name)

  beforeAll(async () => {
    t = await startTestServer()
    await add('Evangelina Soto', '0000006001')
    await add('Ángeles Cano', '0000006002')
    await add('José Ángel Zubiri', '0000006003')
    await add('Ángel Eduardo López', '0000006004')
    await add('Ángel Zapata', '0000006005')
    for (let i = 10; i < 45; i++) await add(`Ángel Número${i}`, `00000070${i}`)
    const r = await t.req('POST', '/api/service-notes', {
      clientId: ids.get('Ángel Zapata'),
      items: [{ deviceType: 'Laptop', brand: 'HP', defect: 'No enciende' }]
    })
    expect(r.status).toBe(201)
  })
  afterAll(() => t.close())

  it('dice cuántos hay aunque solo mande los primeros', async () => {
    const all = await search('angel')
    expect(all.total).toBe(40)
    expect(all.clients).toHaveLength(30)
    // Antes salían por orden alfabético: la "Á" va después de la Z y no aparecía ninguno
    expect(names(all).every((n) => n.startsWith('Ángel '))).toBe(true)
    expect((await search('angel', 5)).clients).toHaveLength(5)
  })

  it('entre iguales, primero quien vino hace menos (con su último equipo)', async () => {
    const [first] = (await search('angel')).clients
    expect(first.name).toBe('Ángel Zapata')
    expect(first.serviceNotes).toHaveLength(1)
  })

  it('con el apellido o parte del teléfono se encuentra, en cualquier orden', async () => {
    expect(names(await search('angel lopez'))).toEqual(['Ángel Eduardo López'])
    expect(names(await search('lópez ángel'))).toEqual(['Ángel Eduardo López'])
    expect(names(await search('angel 6003'))).toEqual(['José Ángel Zubiri'])
    expect(names(await search('7042'))).toEqual(['Ángel Número42'])
    expect(names(await search('000 000-6002'))).toEqual(['Ángeles Cano'])
    // Todas las palabras cuentan: antes bastaba con el pedazo de teléfono
    expect((await search('zapata 6003')).total).toBe(0)
    // "Apellido, Nombre" también; una coma sola no es una búsqueda
    expect(names(await search('López, Ángel'))).toEqual(['Ángel Eduardo López'])
    expect(await search(',')).toEqual({ total: 0, clients: [] })
  })

  it('también por otro de sus números; los de la Papelera no salen', async () => {
    const id = ids.get('Evangelina Soto')
    await t.req('POST', `/api/clients/${id}/phones`, { phone: '0000008123' })
    expect(names(await search('8123'))).toEqual(['Evangelina Soto'])
    expect((await t.req('DELETE', `/api/clients/${id}`)).status).toBe(200)
    expect((await search('8123')).total).toBe(0)
  })

  it('sin nada escrito no busca', async () => {
    expect((await t.req('GET', '/api/clients/search?q=%20')).status).toBe(400)
    expect((await t.req('GET', '/api/clients/search')).status).toBe(400)
  })

  it('la pantalla Clientes busca y ordena igual, sin cortar la lista', async () => {
    const r = await t.req<{ name: string }[]>('GET', '/api/clients?withStats=true&q=angel')
    expect(r.data).toHaveLength(39)
    expect(r.data[0].name).toBe('Ángel Zapata')
    expect(r.data.at(-1)?.name).toBe('Ángeles Cano')
  })

  it('el que se acaba de registrar no queda al final por no tener notas', async () => {
    await add('Ángel Nuevo', '0000006011')
    await add('Ángel', '0000006012')
    await add('Ángel Otro', '0000006013')
    // El que se llama justo así, luego los demás por lo más reciente
    expect(names(await search('angel')).slice(0, 4)).toEqual([
      'Ángel',
      'Ángel Otro',
      'Ángel Nuevo',
      'Ángel Zapata'
    ])
    const list = await t.req<{ name: string }[]>('GET', '/api/clients?withStats=true&q=angel')
    expect(list.data.slice(0, 2).map((c) => c.name)).toEqual(['Ángel', 'Ángel Otro'])
  })
})
