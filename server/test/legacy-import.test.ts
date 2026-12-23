import path from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  convertLegacy,
  parseCost,
  parseLongDate,
  parseShortDateTime,
  type LegacyClienteRow,
  type LegacyServicioRow
} from '../src/lib/legacy-format'
import { startTestServer, type TestServer } from './helpers'

// Datos INVENTADOS con la forma de la base del programa anterior (nunca datos reales:
// el repo es público). Teléfonos imposibles 000…
const clientes: LegacyClienteRow[] = [
  { Id: 26, Nombre: 'JUAN', ApellidoP: 'PEREZ', ApellidoM: 'LOPEZ', Telefono: '0000002001' },
  // Mismo teléfono que el 26: se juntan; se queda el nombre del que tiene la nota más reciente
  { Id: 40, Nombre: 'JUAN CARLOS', ApellidoP: 'PEREZ', ApellidoM: '', Telefono: '000 000 2001' },
  // El programa anterior ponía "NA" cuando faltaba un apellido
  { Id: 41, Nombre: 'ANA', ApellidoP: 'RUIZ', ApellidoM: 'NA', Telefono: '0000002002' },
  // Teléfono incompleto (así venían algunos en la base real)
  { Id: 42, Nombre: 'LUIS', ApellidoP: 'NA', ApellidoM: 'NA', Telefono: '\r\n00002003' },
  // Cliente sin notas: también se trae
  { Id: 43, Nombre: 'SOFIA', ApellidoP: 'MORA', ApellidoM: '', Telefono: '0000002004' },
  // Sin nombre de verdad
  { Id: 44, Nombre: 'X', ApellidoP: 'NA', ApellidoM: null, Telefono: '0000002005' }
]

const servicios: LegacyServicioRow[] = [
  {
    Id: 21,
    Fecha: 'lunes, 18 de noviembre de 2024',
    Aparato: 'TV 50',
    Marca: 'LG',
    Defecto: 'NO ENCIENDE',
    Notas: 'NO',
    Costo: '0',
    idCliente: 26,
    Avisado: 'SI',
    FechaDeAviso: '20/11/2024 05:30:12 p. m.',
    FechaDeEntrega: '22/11/2024 11:05:00 a. m.',
    Reparacion: 'CAMBIO DE FUENTE'
  },
  {
    Id: 22,
    Fecha: 'miércoles, 3 de septiembre de 2025',
    Aparato: 'LAPTOP',
    Marca: 'HP',
    Defecto: 'PANTALLA ROTA',
    Notas: 'SIN CARGADOR',
    Costo: '1,200',
    idCliente: 40,
    Avisado: 'SI',
    FechaDeAviso: '10/09/2025 12:15:00 p. m.',
    FechaDeEntrega: ' '
  },
  {
    Id: 23,
    Fecha: 'domingo, 21 de diciembre de 2026',
    Aparato: 'bocina',
    Marca: '',
    Defecto: 'no suena',
    Notas: '',
    Costo: '350',
    idCliente: 41,
    Avisado: 'NO',
    FechaDeAviso: ' ',
    FechaDeEntrega: ''
  },
  {
    Id: 24,
    Fecha: 'domingo, 21 de diciembre de 2026',
    Aparato: 'microondas',
    Marca: 'Mabe',
    Defecto: 'no calienta',
    Notas: null,
    Costo: '',
    idCliente: 42,
    Avisado: 'NO',
    FechaDeAviso: null,
    FechaDeEntrega: null
  }
]

describe('programa anterior: conversión', () => {
  it('entiende las fechas del programa anterior', () => {
    const d = parseLongDate('lunes, 18 de noviembre de 2024')!
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2024, 10, 18])
    expect(parseLongDate('miércoles, 3 de septiembre de 2025')!.getMonth()).toBe(8)
    expect(parseLongDate('31 de febrero de 2025')).toBeNull()
    const t = parseShortDateTime('20/11/2024 05:30:12 p. m.')!
    expect([t.getDate(), t.getMonth(), t.getHours(), t.getMinutes()]).toEqual([20, 10, 17, 30])
    expect(parseShortDateTime('01/02/2025 12:10:00 a. m.')!.getHours()).toBe(0)
    expect(parseShortDateTime(' ')).toBeNull()
  })

  it('entiende los costos ("0" es sin costo)', () => {
    expect(parseCost('0')).toBeNull()
    expect(parseCost('')).toBeNull()
    expect(parseCost('1,200')).toBe(1200)
    expect(parseCost('$350')).toBe(350)
    expect(parseCost('pendiente')).toBeNull()
  })

  it('junta clientes con el mismo teléfono y pasa el estado de cada nota', () => {
    const d = convertLegacy(clientes, servicios)
    expect(d.clients).toHaveLength(5)
    expect(d.mergedClients).toBe(1)
    expect(d.incompletePhones).toBe(1)
    const juan = d.clients.find((c) => c.phone === '0000002001')!
    expect(juan.name).toBe('JUAN CARLOS PEREZ') // el de la nota más reciente (22)
    expect(juan.legacyIds.sort()).toEqual([26, 40])
    const names = (phone: string): string | undefined =>
      d.clients.find((c) => c.phone === phone)?.name
    expect(names('0000002002')).toBe('ANA RUIZ')
    expect(names('00002003')).toBe('LUIS')
    expect(names('0000002005')).toBe('Sin nombre')

    const [n21, n22, n23, n24] = d.notes
    expect(n21).toMatchObject({ ticketSeq: 21, status: 'delivered', notes: null, finalCost: null })
    expect(n21.workDone).toBe('CAMBIO DE FUENTE')
    expect(n21.deliveredAt!.getDate()).toBe(22)
    expect(n22).toMatchObject({ status: 'completed', notes: 'SIN CARGADOR', finalCost: 1200 })
    expect(n22.notifiedAt!.getDate()).toBe(10)
    expect(n23).toMatchObject({ status: 'pending', estimatedCost: 350, brand: '' })
    expect(n24).toMatchObject({ status: 'pending', clientPhone: '00002003' })
    expect(d.skipped).toEqual([])
  })
})

describe('programa anterior: pasar los datos', () => {
  let t: TestServer
  type Svc = typeof import('../src/services/legacy-import')
  let svc: Svc

  beforeAll(async () => {
    t = await startTestServer()
    svc = await import('../src/services/legacy-import')
  })
  afterAll(() => t.close())

  it('trae clientes y notas con su folio, y la siguiente nota sigue después del último', async () => {
    const data = convertLegacy(clientes, servicios)
    const preview = await svc.previewLegacyData('Servicio.accdb', data, 3)
    expect(preview.clients).toMatchObject({ total: 5, new: 5, merged: 1, incompletePhones: 1 })
    expect(preview.notes).toMatchObject({ total: 4, new: 4, conflicts: [] })
    expect(preview.notes.byStatus).toEqual({ pending: 2, completed: 1, delivered: 1 })
    expect(preview.nextTicket).toBe('ID-0025')

    const result = await svc.importLegacyData('Servicio.accdb', data, 3, {
      dataDir: t.dir,
      device: 'PC-PRUEBA'
    })
    expect(result.notes.new).toBe(4)
    expect(path.dirname(result.savedCopy)).toBe(path.join(t.dir, 'antes-de-importar'))

    const notes = await t.req<{ notes: { ticketNumber: string; status: string }[] }>(
      'GET',
      '/api/service-notes?limit=50'
    )
    const tickets = notes.data.notes.map((n) => n.ticketNumber)
    expect(tickets).toEqual(expect.arrayContaining(['ID-0021', 'ID-0022', 'ID-0023', 'ID-0024']))

    const clients = await t.req<{ name: string; phone: string }[]>('GET', '/api/clients?q=perez')
    expect(clients.data.map((c) => c.name)).toEqual(['JUAN CARLOS PEREZ'])
    // El otro nombre con ese teléfono se guarda y también se encuentra
    const byOther = await t.req<{ name: string; otherNames: string }[]>(
      'GET',
      '/api/clients?q=lopez'
    )
    expect(byOther.data.map((c) => c.name)).toEqual(['JUAN CARLOS PEREZ'])
    expect(byOther.data[0].otherNames).toBe('JUAN PEREZ LOPEZ')
    // Cada nota conserva el nombre con el que se hizo (si era otro)
    const names = await t.sql<{ ticket_seq: number; client_name: string | null }>(
      'SELECT ticket_seq, client_name FROM service_notes WHERE ticket_seq IN (21, 22) ORDER BY ticket_seq'
    )
    expect(names.map((r) => r.client_name)).toEqual(['JUAN PEREZ LOPEZ', null])

    // La siguiente nota nueva es la 25
    const juan = clients.data[0] as { id?: string }
    const created = await t.req<{ ticketNumber: string }>('POST', '/api/service-notes', {
      clientId: juan.id,
      items: [{ deviceType: 'tele', brand: 'LG', defect: 'Prueba' }],
      sendWhatsApp: false
    })
    expect(created.status).toBe(201)
    expect(created.data.ticketNumber).toBe('ID-0025')

    // La entregada lleva garantía y quedó en el historial
    const [w] = await t.sql<{ n: number }>('SELECT COUNT(*) AS n FROM warranties')
    expect(Number(w.n)).toBe(1)
    const [a] = await t.sql<{ summary: string }>(
      "SELECT summary FROM audit_log WHERE action = 'legacy-import'"
    )
    expect(a.summary).toContain('5 clientes y 4 notas')
  })

  it('otra vez con datos más nuevos: no duplica, solo avanza lo que avanzó', async () => {
    const newer = servicios.map((s) =>
      s.Id === 23 ? { ...s, Avisado: 'SI', FechaDeAviso: '22/12/2026 10:00:00 a. m.' } : s
    )
    newer.push({
      Id: 26,
      Fecha: 'lunes, 22 de diciembre de 2026',
      Aparato: 'TV',
      Marca: 'Sony',
      Defecto: 'sin imagen',
      idCliente: 43,
      Avisado: 'NO'
    })
    const data = convertLegacy(clientes, newer)
    const preview = await svc.previewLegacyData('Servicio.accdb', data, 0)
    // La 25 ya es del programa nuevo, pero el anterior no la tiene: no choca
    expect(preview.notes).toMatchObject({ new: 1, advance: 1, unchanged: 3, conflicts: [] })
    expect(preview.clients.new).toBe(0)

    await svc.importLegacyData('Servicio.accdb', data, 0, { dataDir: t.dir, device: 'PC-PRUEBA' })
    const [{ n }] = await t.sql<{ n: number }>('SELECT COUNT(*) AS n FROM service_notes')
    expect(Number(n)).toBe(6) // 21-24, la 25 nueva y la 26
    const [b] = await t.sql<{ status: string }>(
      'SELECT status FROM service_notes WHERE ticket_seq = 23'
    )
    expect(b.status).toBe('completed')
    const [{ value }] = await t.sql<{ value: number }>(
      "SELECT value FROM counters WHERE name = 'ticket'"
    )
    expect(Number(value)).toBe(26)
  })

  it('repara los nombres de lo que se trajo con una versión anterior', async () => {
    await t.exec('UPDATE clients SET other_names = NULL')
    await t.exec('UPDATE service_notes SET client_name = NULL')
    const data = convertLegacy(clientes, servicios)
    const preview = await svc.previewLegacyData('Servicio.accdb', data, 0)
    expect(preview.notes.new).toBe(0)
    expect(preview.names).toEqual({ clients: 1, notes: 1 })
    await svc.importLegacyData('Servicio.accdb', data, 0, { dataDir: t.dir, device: 'PC-PRUEBA' })
    const [n21] = await t.sql<{ client_name: string | null }>(
      'SELECT client_name FROM service_notes WHERE ticket_seq = 21'
    )
    expect(n21.client_name).toBe('JUAN PEREZ LOPEZ')
    const again = await svc.previewLegacyData('Servicio.accdb', data, 0)
    expect(again.names).toEqual({ clients: 0, notes: 0 })
  })

  it('un folio hecho en el programa nuevo no se pisa: se avisa', async () => {
    const data = convertLegacy(clientes, [
      ...servicios,
      { Id: 25, Fecha: 'lunes, 22 de diciembre de 2026', Defecto: 'x', idCliente: 41 }
    ])
    const preview = await svc.previewLegacyData('Servicio.accdb', data, 0)
    expect(preview.notes.conflicts).toEqual(['ID-0025'])
  })

  it('solo con PIN y solo en la PC principal (canal local)', async () => {
    const r = await t.req<{ code: string }>('POST', '/api/legacy-import/run', {
      file: '/no/existe/Servicio.accdb'
    })
    expect(r.status).toBe(403)
    expect(r.data.code).toBe('ADMIN_REQUIRED')
    const p = await t.req<{ error: string }>('POST', '/api/legacy-import/preview', {
      file: '/no/existe/Servicio.accdb'
    })
    expect(p.status).toBe(400)
    expect(p.data.error).toContain('No se encontró el archivo')
    const bad = await t.req<{ error: string }>('POST', '/api/legacy-import/preview', {
      file: '/etc/passwd'
    })
    expect(bad.status).toBe(400)
    expect(bad.data.error).toContain('.accdb')
  })
})
