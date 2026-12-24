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

  it('y leen igual lo que se busca: un teléfono con espacios es una sola palabra', () => {
    expect(server.queryWords('867 123-4567')).toEqual(['8671234567'])
    expect(server.queryWords('Ángel 4567')).toEqual(['angel', '4567'])
    for (const q of [
      '867 123-4567',
      '+52 867 123 4567',
      '(867) 12',
      'Ángel 4567',
      'TV / LG',
      ',',
      ''
    ])
      expect(screen.queryWords(q), `“${q}”`).toEqual(server.queryWords(q))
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

describe('buscar en Notas', () => {
  let t: TestServer
  const phone = '0000006101'

  const search = async (q: string): Promise<string[]> => {
    const r = await t.req<{ notes: { ticketNumber: string }[] }>(
      'GET',
      `/api/service-notes?q=${encodeURIComponent(q)}`
    )
    expect(r.status).toBe(200)
    return r.data.notes.map((n) => n.ticketNumber)
  }
  /** Una nota con un ID conocido */
  const note = async (
    seq: number,
    newClient: { name: string; phone: string } | string,
    ...items: [deviceType: string, brand: string, model: string][]
  ): Promise<string> => {
    await t.exec(`UPDATE counters SET value = ${seq - 1} WHERE name = 'ticket'`)
    const r = await t.req<{ clientId: string; ticketNumber: string }>(
      'POST',
      '/api/service-notes',
      {
        ...(typeof newClient === 'string' ? { clientId: newClient } : { newClient }),
        items: items.map(([deviceType, brand, model]) => ({
          deviceType,
          brand,
          model,
          defect: 'No enciende'
        })),
        sendWhatsApp: false
      }
    )
    expect(r.data.ticketNumber).toBe(`ID-${seq}`)
    return r.data.clientId
  }

  beforeAll(async () => {
    t = await startTestServer()
    await t.req('POST', '/api/clients', { name: 'Contador', phone: '0000006100' })
    await t.exec("INSERT OR IGNORE INTO counters (name, value) VALUES ('ticket', 0)")
    const angel = await note(1171, { name: 'Ángel Eduardo Martínez', phone }, [
      'Laptop',
      'HP',
      'Pavilion 15'
    ])
    await t.req('POST', `/api/clients/${angel}/phones`, { phone: '0000006199' })
    await note(
      1172,
      { name: 'Ángel Soto', phone: '0000006102' },
      ['Celular', 'Apple', 'iPhone 8'],
      ['Celular', 'Apple', 'iPhone 11']
    )
    const maria = await note(1183, { name: 'María Ruiz', phone: '0000006103' }, [
      'Celular',
      'Apple',
      'iPhone 11'
    ])
    await note(1184, maria, ['Televisión', 'Samsung', 'UN32J4000'])
    await note(1185, maria, ['Celular', 'Apple', 'iPhone 5s'])
    await note(1186, { name: 'Luis Vega', phone: '0000001171' }, ['Tablet', 'Lenovo', 'M10'])
  })
  afterAll(() => t.close())

  it('las palabras van en cualquier orden y pueden ser del cliente y del aparato', async () => {
    expect(await search('angel')).toEqual(['ID-1172', 'ID-1171'])
    expect(await search('angel martinez')).toEqual(['ID-1171'])
    expect(await search('Martínez, Ángel')).toEqual(['ID-1171'])
    expect(await search('angel laptop')).toEqual(['ID-1171'])
    expect(await search('pavilion hp eduardo')).toEqual(['ID-1171'])
    expect(await search('angel tablet')).toEqual([])
  })

  it('por cualquiera de sus teléfonos, también junto con el nombre', async () => {
    expect(await search('6199')).toEqual(['ID-1171'])
    expect(await search('angel 6101')).toEqual(['ID-1171'])
    for (const q of ['000 000-6101', '+52 000 000 6101', '044 0000006101', '(000) 000 6101'])
      expect(await search(q), q).toEqual(['ID-1171'])
  })

  it('un número corto es del modelo, no del ID que traen todas', async () => {
    // El ID-1183 y el ID-1184 también llevan un 8
    expect(await search('iphone 8')).toEqual(['ID-1172'])
    expect(await search('apple 11 iphone')).toEqual(['ID-1183', 'ID-1172'])
    expect(await search('samsung 32')).toEqual(['ID-1184'])
    expect(await search('iphone 5s')).toEqual(['ID-1185'])
    expect(await search('5s')).toEqual(['ID-1185'])
  })

  it('por su ID, como se escriba', async () => {
    for (const q of ['1172-b', '1172 B', '1172b', 'id 1172 b', 'ID-1172-B'])
      expect(await search(q), q).toEqual(['ID-1172'])
    expect(await search('1172-c')).toEqual([])
    // Solo el número también puede ser parte de un teléfono; con "ID" ya no
    expect(await search('1171')).toEqual(['ID-1186', 'ID-1171'])
    for (const q of ['id 1171', 'ID-1171', 'id1171'])
      expect(await search(q), q).toEqual(['ID-1171'])
    expect(await search('id 117')).toEqual(['ID-1172', 'ID-1171'])
    expect(await search('angel id-1172')).toEqual(['ID-1172'])
  })
})
