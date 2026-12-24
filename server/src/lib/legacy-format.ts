/**
 * Base del programa anterior (Access: Servicio.accdb) → datos de Chentel. Sin base
 * de datos, para poder probarlo. Tablas que se leen:
 * - Cliente: Id, Nombre, ApellidoP, ApellidoM, Telefono
 * - Servicio: Id (el folio), Fecha ("lunes, 18 de noviembre de 2024"), Aparato, Marca,
 *   Defecto, Notas (accesorios: "SIN CARGADOR"; "NO" = nada), Costo (texto, "0" = sin
 *   costo), idCliente, Avisado ("SI"/"NO"), FechaDeAviso y FechaDeEntrega
 *   ("21/12/2026 05:30:12 p. m."), Reparacion
 * Las fotos (tabla Fotos) no se pasan: el programa nuevo todavía no tiene fotos.
 */
import { NO_NAME } from './client-names'
import { onlyDigits } from './text'

export interface LegacyClienteRow {
  Id: number
  Nombre?: string | null
  ApellidoP?: string | null
  ApellidoM?: string | null
  Telefono?: string | null
}

export interface LegacyServicioRow {
  Id: number
  Fecha?: string | null
  Aparato?: string | null
  Marca?: string | null
  Defecto?: string | null
  Notas?: string | null
  Costo?: string | null
  idCliente?: number | null
  FechaDeAviso?: string | null
  FechaDeEntrega?: string | null
  Avisado?: string | null
  Reparacion?: string | null
}

export interface LegacyClient {
  /** Teléfono (10 dígitos; menos si así venía): es la llave para juntar repetidos */
  phone: string
  name: string
  /** Ids del programa anterior que se juntaron en este cliente */
  legacyIds: number[]
  /** Otros nombres con los que aparecía ese teléfono (se guardan para buscarlo) */
  otherNames: string[]
}

export type LegacyItemStatus = 'pending' | 'completed' | 'delivered'

export interface LegacyNote {
  ticketSeq: number
  date: Date
  clientPhone: string
  /** Nombre del registro de cliente de esa nota en el programa anterior */
  clientName: string
  deviceType: string | null
  brand: string
  defect: string
  notes: string | null
  workDone: string | null
  estimatedCost: number | null
  finalCost: number | null
  status: LegacyItemStatus
  notifiedAt: Date | null
  deliveredAt: Date | null
}

export interface LegacyData {
  clients: LegacyClient[]
  notes: LegacyNote[]
  /** Clientes con teléfono de menos de 10 dígitos (se pasan con lo que traen) */
  incompletePhones: number
  /** Clientes del programa anterior que se juntaron con otro por tener el mismo teléfono */
  mergedClients: number
  /** Notas que no se pudieron pasar (sin cliente o sin fecha) */
  skipped: { ticketSeq: number; reason: string }[]
}

const MONTHS: Record<string, number> = {
  enero: 0,
  febrero: 1,
  marzo: 2,
  abril: 3,
  mayo: 4,
  junio: 5,
  julio: 6,
  agosto: 7,
  septiembre: 8,
  setiembre: 8,
  octubre: 9,
  noviembre: 10,
  diciembre: 11
}

const clean = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim()

/** "lunes, 18 de noviembre de 2024" → 18 nov 2024 a mediodía (hora local). */
export function parseLongDate(text: string | null | undefined): Date | null {
  const m = /(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/i.exec(clean(text))
  if (!m) return null
  const month =
    MONTHS[
      m[2]
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    ]
  if (month === undefined) return null
  const d = new Date(Number(m[3]), month, Number(m[1]), 12, 0, 0)
  return d.getMonth() === month ? d : null
}

/** "21/12/2026 05:30:12 p. m." → fecha y hora local (también sin hora o en 24 h). */
export function parseShortDateTime(text: string | null | undefined): Date | null {
  const t = clean(text).toLowerCase()
  const m =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s*m?\.?)?/.exec(
      t
    )
  if (!m) return null
  const [day, month, year] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
  let hour = m[4] ? Number(m[4]) : 12
  const minute = m[5] ? Number(m[5]) : 0
  const second = m[6] ? Number(m[6]) : 0
  if (m[7] === 'p' && hour < 12) hour += 12
  if (m[7] === 'a' && hour === 12) hour = 0
  const d = new Date(year, month, day, hour, minute, second)
  return d.getMonth() === month && d.getDate() === day ? d : null
}

/** "1,200" / "$350" / "0" → número; 0 o vacío → null (en el programa anterior "0" = sin costo). */
export function parseCost(text: string | null | undefined): number | null {
  const t = clean(text)
    .replace(/[$\s]/g, '')
    .replace(/,(?=\d{3}\b)/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return n > 0 ? n : null
}

/** Las "Notas" eran los accesorios; "NO" (o nada) quiere decir que no dejó nada. */
function cleanNotes(text: string | null | undefined): string | null {
  const t = clean(text)
  if (!t || /^(no|n\/a|na|-+|\.+|ninguno|nada)$/i.test(t)) return null
  return t
}

/** Parte del nombre: el programa anterior ponía "NA" (o "X") cuando faltaba un apellido. */
function namePart(text: string | null | undefined): string {
  const t = clean(text)
  return /^(n\.?\s*\/?\s*a\.?|x+|-+|\.+)$/i.test(t) ? '' : t
}

/** Para comparar nombres: sin acentos, mayúsculas ni espacios de más. */
function sameName(name: string): string {
  return clean(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
}

function phoneKey(raw: string | null | undefined): string {
  const digits = onlyDigits(raw)
  return digits.length >= 10 ? digits.slice(-10) : digits
}

export function convertLegacy(
  clientes: LegacyClienteRow[],
  servicios: LegacyServicioRow[]
): LegacyData {
  // El nombre del cliente que se queda al juntar repetidos: el de la nota más reciente
  const lastNoteOf = new Map<number, number>()
  for (const s of servicios) {
    if (s.idCliente != null)
      lastNoteOf.set(s.idCliente, Math.max(lastNoteOf.get(s.idCliente) ?? 0, s.Id))
  }

  const byPhone = new Map<string, { client: LegacyClient; rank: number; names: string[] }>()
  const phoneOfLegacy = new Map<number, string>()
  const nameOfLegacy = new Map<number, string>()
  let incompletePhones = 0
  let mergedClients = 0
  for (const c of clientes) {
    const phone = phoneKey(c.Telefono)
    const name = clean([c.Nombre, c.ApellidoP, c.ApellidoM].map(namePart).join(' ')) || NO_NAME
    if (!phone) continue
    if (phone.length < 10) incompletePhones++
    phoneOfLegacy.set(c.Id, phone)
    nameOfLegacy.set(c.Id, name)
    const rank = lastNoteOf.get(c.Id) ?? 0
    const found = byPhone.get(phone)
    if (!found) {
      byPhone.set(phone, {
        client: { phone, name, legacyIds: [c.Id], otherNames: [] },
        rank,
        names: [name]
      })
      continue
    }
    mergedClients++
    const newest = c.Id > Math.max(...found.client.legacyIds)
    found.client.legacyIds.push(c.Id)
    found.names.push(name)
    // El nombre del que tiene la nota más reciente; si empatan, el del registro más nuevo
    if (rank > found.rank || (rank === found.rank && newest)) {
      found.client.name = name
      found.rank = rank
    }
  }

  const notes: LegacyNote[] = []
  const skipped: LegacyData['skipped'] = []
  for (const s of [...servicios].sort((a, b) => a.Id - b.Id)) {
    const clientPhone = s.idCliente != null ? phoneOfLegacy.get(s.idCliente) : undefined
    if (!clientPhone) {
      skipped.push({ ticketSeq: s.Id, reason: 'sin cliente' })
      continue
    }
    const date = parseLongDate(s.Fecha) ?? parseShortDateTime(s.Fecha)
    if (!date) {
      skipped.push({ ticketSeq: s.Id, reason: 'sin fecha' })
      continue
    }
    const delivered = clean(s.FechaDeEntrega) !== ''
    const notified = clean(s.Avisado).toUpperCase() === 'SI'
    const status: LegacyItemStatus = delivered ? 'delivered' : notified ? 'completed' : 'pending'
    const cost = parseCost(s.Costo)
    notes.push({
      ticketSeq: s.Id,
      date,
      clientPhone,
      clientName: nameOfLegacy.get(s.idCliente!) ?? '',
      deviceType: clean(s.Aparato) || null,
      brand: namePart(s.Marca), // "X", "NA", "-" = sin marca
      defect: clean(s.Defecto),
      notes: cleanNotes(s.Notas),
      workDone: clean(s.Reparacion) || null,
      estimatedCost: status === 'pending' ? cost : null,
      finalCost: status === 'pending' ? null : cost,
      status,
      notifiedAt: notified ? (parseShortDateTime(s.FechaDeAviso) ?? date) : null,
      deliveredAt: delivered ? (parseShortDateTime(s.FechaDeEntrega) ?? date) : null
    })
  }

  // Los otros nombres de cada teléfono, sin repetir (sin importar mayúsculas ni acentos)
  for (const v of byPhone.values()) {
    const seen = new Set([sameName(v.client.name)])
    for (const n of v.names) {
      if (seen.has(sameName(n)) || n === NO_NAME) continue
      seen.add(sameName(n))
      v.client.otherNames.push(n)
    }
  }

  return {
    clients: [...byPhone.values()].map((v) => v.client),
    notes,
    incompletePhones,
    mergedClients,
    skipped
  }
}
