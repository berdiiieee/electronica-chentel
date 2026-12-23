import fs from 'fs'
import path from 'path'
import { prisma, type Tx } from '../lib/prisma'
import { changes } from '../lib/changes'
import { buildSearchText } from '../lib/text'
import { noteSearchText } from '../lib/note-status'
import {
  convertLegacy,
  type LegacyClienteRow,
  type LegacyData,
  type LegacyNote,
  sameName,
  type LegacyServicioRow
} from '../lib/legacy-format'
import { HttpError } from '../lib/errors'
import { formatTicket, TICKET_COUNTER } from './ticket'
import { getInternal, getSettings } from './settings'
import { audit } from './audit'
import { clientIdsByPhone } from './client-phones'

/**
 * Traer los clientes y las notas del programa anterior (Servicio.accdb). Se puede
 * correr otra vez (por ejemplo, el día que dejan el programa anterior): los clientes
 * se buscan por teléfono, las notas por folio, y nada se duplica.
 * - Una nota que ya se trajo antes solo avanza (en taller → lista → entregada) si en
 *   el programa anterior avanzó y en el nuevo nadie la movió más allá.
 * - Un folio que ya existe en el programa nuevo y NO vino del anterior (una prueba)
 *   no se toca: se avisa en el resumen.
 * - El contador queda después del último folio: la siguiente nota nueva sigue ahí.
 */
const IMPORTED_KEY = 'legacyImport'
const MAX_FILE_BYTES = 300 * 1024 * 1024
const RANK: Record<string, number> = { pending: 0, completed: 1, delivered: 2 }

interface ImportedRecord {
  /** Folios que vinieron del programa anterior */
  seqs: number[]
  lastAt: string
}

export interface LegacyPreview {
  file: string
  clients: {
    total: number
    new: number
    existing: number
    merged: number
    incompletePhones: number
  }
  notes: {
    total: number
    new: number
    /** Ya traídas antes que avanzaron en el programa anterior */
    advance: number
    /** Ya traídas antes, sin cambios */
    unchanged: number
    /** Folios que ya existen en el programa nuevo y no vinieron del anterior */
    conflicts: string[]
    byStatus: { pending: number; completed: number; delivered: number }
    firstDate: string | null
    lastDate: string | null
  }
  /**
   * Nombres que se guardan o corrigen: otros nombres de clientes que se juntaron por
   * tener el mismo teléfono, y el nombre que tenía cada nota de esos clientes
   */
  names: { clients: number; notes: number }
  lastTicket: string | null
  nextTicket: string
  photos: number
}

export interface LegacyResult extends LegacyPreview {
  savedCopy: string
}

/** Lee el archivo de Access y lo convierte (no toca la base). */
export async function readLegacyFile(file: string): Promise<{ data: LegacyData; photos: number }> {
  if (!path.isAbsolute(file) || !/\.(accdb|mdb)$/i.test(file))
    throw new HttpError(400, 'Elige el archivo de la base del programa anterior (.accdb).')
  let stat: fs.Stats
  try {
    stat = fs.statSync(file)
  } catch {
    throw new HttpError(400, 'No se encontró el archivo. Revisa que siga en esa carpeta.')
  }
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES)
    throw new HttpError(400, 'Ese archivo no parece ser la base del programa anterior.')

  const { default: MDBReader } = await import('mdb-reader')
  let reader: InstanceType<typeof MDBReader>
  try {
    reader = new MDBReader(fs.readFileSync(file))
  } catch {
    throw new HttpError(
      400,
      'No se pudo abrir el archivo. Si el programa anterior está abierto, ciérralo e intenta otra vez.'
    )
  }
  const tables = reader.getTableNames()
  if (!tables.includes('Cliente') || !tables.includes('Servicio'))
    throw new HttpError(
      400,
      'Ese archivo no es la base del programa anterior (no tiene clientes ni servicios).'
    )
  const pick = <T>(table: string, columns: string[]): T[] =>
    reader.getTable(table).getData({ columns }) as T[]
  const clientes = pick<LegacyClienteRow>('Cliente', [
    'Id',
    'Nombre',
    'ApellidoP',
    'ApellidoM',
    'Telefono'
  ])
  const servicios = pick<LegacyServicioRow>('Servicio', [
    'Id',
    'Fecha',
    'Aparato',
    'Marca',
    'Defecto',
    'Notas',
    'Costo',
    'idCliente',
    'FechaDeAviso',
    'FechaDeEntrega',
    'Avisado',
    'Reparacion'
  ])
  const photos = tables.includes('Fotos') ? reader.getTable('Fotos').rowCount : 0
  return { data: convertLegacy(clientes, servicios), photos }
}

interface Plan {
  newNotes: LegacyNote[]
  advance: LegacyNote[]
  unchanged: number
  conflicts: number[]
  newClients: number
  existingClients: number
  counter: number
  imported: Set<number>
  /** Cliente que ya existe → sus otros nombres (si cambian) */
  clientNames: Map<string, string | null>
  /** Notas ya traídas a las que les cambia el nombre que tenían */
  noteNames: { seq: number; clientName: string | null }[]
  /** Teléfono → id y nombre del cliente que ya existe */
  existing: Map<string, { id: string; name: string }>
}

/** Junta los otros nombres sin repetir y sin el nombre principal; uno por línea. */
export function mergeNames(name: string, current: string | null, more: string[]): string | null {
  const seen = new Set([sameName(name)])
  const out: string[] = []
  for (const n of [...(current ?? '').split('\n'), ...more]) {
    const t = n.trim()
    if (!t || t === 'Sin nombre' || seen.has(sameName(t))) continue
    seen.add(sameName(t))
    out.push(t)
  }
  return out.length ? out.join('\n') : null
}

/** El nombre que se guarda en la nota: solo si es distinto al del cliente. */
function noteName(legacyName: string, clientName: string): string | null {
  return legacyName && sameName(legacyName) !== sameName(clientName) ? legacyName : null
}

async function makePlan(data: LegacyData, tx: Tx): Promise<Plan> {
  const imported = new Set((await getInternal<ImportedRecord>(IMPORTED_KEY))?.seqs ?? [])
  const existingNotes = await tx.serviceNote.findMany({
    where: { ticketSeq: { in: data.notes.map((n) => n.ticketSeq) } },
    select: {
      ticketSeq: true,
      clientName: true,
      client: { select: { name: true } },
      items: { select: { status: true } }
    }
  })
  const bySeq = new Map(existingNotes.map((n) => [n.ticketSeq, n]))
  const plan: Plan = {
    newNotes: [],
    advance: [],
    unchanged: 0,
    conflicts: [],
    newClients: 0,
    existingClients: 0,
    counter: (await tx.counter.findUnique({ where: { name: TICKET_COUNTER } }))?.value ?? 0,
    imported,
    clientNames: new Map(),
    noteNames: [],
    existing: new Map()
  }
  for (const n of data.notes) {
    const current = bySeq.get(n.ticketSeq)
    if (!current) {
      plan.newNotes.push(n)
      continue
    }
    if (!imported.has(n.ticketSeq)) {
      plan.conflicts.push(n.ticketSeq)
      continue
    }
    const name = noteName(n.clientName, current.client.name)
    if (name !== current.clientName) plan.noteNames.push({ seq: n.ticketSeq, clientName: name })
    if (current.items.length === 1 && (RANK[n.status] ?? 0) > (RANK[current.items[0].status] ?? 99))
      plan.advance.push(n)
    else plan.unchanged++
  }
  const phones = await clientIdsByPhone(
    tx,
    data.clients.map((c) => c.phone)
  )
  const rows = await tx.client.findMany({
    where: { id: { in: [...new Set(phones.values())] } },
    select: { id: true, name: true, otherNames: true }
  })
  const byId = new Map(rows.map((r) => [r.id, r]))
  for (const c of data.clients) {
    const row = byId.get(phones.get(c.phone) ?? '')
    if (!row) continue
    plan.existing.set(c.phone, { id: row.id, name: row.name })
    const names = mergeNames(row.name, row.otherNames, [c.name, ...c.otherNames])
    if (names !== row.otherNames) plan.clientNames.set(row.id, names)
  }
  plan.existingClients = plan.existing.size
  plan.newClients = data.clients.length - plan.existingClients
  return plan
}

function summarize(file: string, data: LegacyData, plan: Plan, photos: number): LegacyPreview {
  const maxSeq = data.notes.reduce((m, n) => Math.max(m, n.ticketSeq), 0)
  const dates = data.notes.map((n) => n.date.getTime())
  const byStatus = { pending: 0, completed: 0, delivered: 0 }
  for (const n of plan.newNotes) byStatus[n.status]++
  return {
    file: path.basename(file),
    clients: {
      total: data.clients.length,
      new: plan.newClients,
      existing: plan.existingClients,
      merged: data.mergedClients,
      incompletePhones: data.incompletePhones
    },
    notes: {
      total: data.notes.length,
      new: plan.newNotes.length,
      advance: plan.advance.length,
      unchanged: plan.unchanged,
      conflicts: plan.conflicts.map(formatTicket),
      byStatus,
      firstDate: dates.length ? new Date(Math.min(...dates)).toISOString() : null,
      lastDate: dates.length ? new Date(Math.max(...dates)).toISOString() : null
    },
    names: { clients: plan.clientNames.size, notes: plan.noteNames.length },
    lastTicket: maxSeq ? formatTicket(maxSeq) : null,
    nextTicket: formatTicket(Math.max(plan.counter, maxSeq) + 1),
    photos
  }
}

export async function previewLegacy(file: string): Promise<LegacyPreview> {
  const { data, photos } = await readLegacyFile(file)
  return previewLegacyData(file, data, photos)
}

/** Vista previa con los datos ya convertidos (separado para probarlo sin un .accdb). */
export async function previewLegacyData(
  file: string,
  data: LegacyData,
  photos: number
): Promise<LegacyPreview> {
  return summarize(file, data, await makePlan(data, prisma), photos)
}

function itemFields(n: LegacyNote): {
  status: string
  notifiedAt: Date | null
  deliveredAt: Date | null
  finalCost: number | undefined
} {
  return {
    status: n.status,
    notifiedAt: n.notifiedAt,
    deliveredAt: n.deliveredAt,
    finalCost: n.finalCost ?? undefined
  }
}

async function addWarranty(tx: Tx, itemId: string, n: LegacyNote, days: number): Promise<void> {
  if (n.status !== 'delivered' || !n.deliveredAt || days <= 0) return
  const endDate = new Date(n.deliveredAt)
  endDate.setDate(endDate.getDate() + days)
  await tx.warranty.upsert({
    where: { noteItemId: itemId },
    update: {},
    create: { noteItemId: itemId, startDate: n.deliveredAt, endDate }
  })
}

/** Pasa los datos. Antes guarda una copia de la base actual en antes-de-importar/. */
export async function runLegacyImport(
  file: string,
  opts: { dataDir: string; device: string }
): Promise<LegacyResult> {
  const { data, photos } = await readLegacyFile(file)
  return importLegacyData(file, data, photos, opts)
}

/** Pasa los datos ya convertidos (separado para probarlo sin un .accdb). */
export async function importLegacyData(
  file: string,
  data: LegacyData,
  photos: number,
  opts: { dataDir: string; device: string }
): Promise<LegacyResult> {
  const { warrantyDays } = await getSettings()

  // Copia de la base antes de tocarla, con el mismo SQLite de Prisma (trampa 1)
  const dir = path.join(opts.dataDir, 'antes-de-importar')
  fs.mkdirSync(dir, { recursive: true })
  const savedCopy = path.join(dir, `chentel-${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
  await prisma.$executeRawUnsafe(`VACUUM INTO '${savedCopy.replace(/'/g, "''")}'`)

  const summary = await prisma.$transaction(
    async (tx) => {
      const plan = await makePlan(data, tx)

      // Clientes: los que ya existen (por teléfono) se quedan como están
      // (el número puede ser el principal o uno de los otros números de un cliente)
      const clientIds = await clientIdsByPhone(
        tx,
        data.clients.map((c) => c.phone)
      )
      const nameOf = new Map([...plan.existing].map(([phone, c]) => [phone, c.name]))
      for (const c of data.clients) {
        if (clientIds.has(c.phone)) continue
        // Un cliente sin notas nuevas también se trae (está en la agenda del taller)
        const otherNames = mergeNames(c.name, null, c.otherNames)
        const created = await tx.client.create({
          data: {
            name: c.name,
            phone: c.phone,
            otherNames,
            searchText: buildSearchText(c.name, otherNames)
          }
        })
        clientIds.set(c.phone, created.id)
        nameOf.set(c.phone, c.name)
      }
      // Clientes que ya estaban: guardar los otros nombres con los que aparecían
      for (const [id, otherNames] of plan.clientNames) {
        const row = await tx.client.findUniqueOrThrow({ where: { id }, select: { name: true } })
        await tx.client.update({
          where: { id },
          data: { otherNames, searchText: buildSearchText(row.name, otherNames) }
        })
      }
      for (const fix of plan.noteNames) {
        await tx.serviceNote.update({
          where: { ticketSeq: fix.seq },
          data: { clientName: fix.clientName }
        })
      }

      for (const n of plan.newNotes) {
        const ticketNumber = formatTicket(n.ticketSeq)
        const item = {
          letter: 'A',
          deviceType: n.deviceType,
          brand: n.brand,
          defect: n.defect
        }
        const note = await tx.serviceNote.create({
          data: {
            ticketSeq: n.ticketSeq,
            ticketNumber,
            clientId: clientIds.get(n.clientPhone)!,
            contactPhone: n.clientPhone,
            clientName: noteName(n.clientName, nameOf.get(n.clientPhone) ?? ''),
            status: n.status,
            date: n.date,
            createdAt: n.date,
            deliveredAt: n.deliveredAt,
            searchText: noteSearchText(ticketNumber, [item])
          }
        })
        const created = await tx.noteItem.create({
          data: {
            ...item,
            noteId: note.id,
            position: 0,
            notes: n.notes,
            workDone: n.workDone,
            estimatedCost: n.estimatedCost ?? undefined,
            createdAt: n.date,
            ...itemFields(n)
          }
        })
        await addWarranty(tx, created.id, n, warrantyDays)
        plan.imported.add(n.ticketSeq)
      }

      // Las ya traídas que avanzaron en el programa anterior
      for (const n of plan.advance) {
        const note = await tx.serviceNote.findUnique({
          where: { ticketSeq: n.ticketSeq },
          select: { id: true, items: { select: { id: true } } }
        })
        if (!note || note.items.length !== 1) continue
        await tx.noteItem.update({ where: { id: note.items[0].id }, data: itemFields(n) })
        await tx.serviceNote.update({
          where: { id: note.id },
          data: { status: n.status, deliveredAt: n.deliveredAt }
        })
        await addWarranty(tx, note.items[0].id, n, warrantyDays)
      }

      // El contador nunca retrocede: la siguiente nota nueva va después del último folio
      const maxSeq = data.notes.reduce((m, x) => Math.max(m, x.ticketSeq), 0)
      if (maxSeq > plan.counter) {
        await tx.counter.upsert({
          where: { name: TICKET_COUNTER },
          create: { name: TICKET_COUNTER, value: maxSeq },
          update: { value: maxSeq }
        })
      }

      const record: ImportedRecord = {
        seqs: [...plan.imported].sort((a, b) => a - b),
        lastAt: new Date().toISOString()
      }
      await tx.setting.upsert({
        where: { key: `internal.${IMPORTED_KEY}` },
        create: { key: `internal.${IMPORTED_KEY}`, value: JSON.stringify(record) },
        update: { value: JSON.stringify(record) }
      })

      const result = summarize(file, data, plan, photos)
      await audit(
        {
          action: 'legacy-import',
          entity: 'system',
          summary: `Trajo del programa anterior ${result.clients.new} clientes y ${result.notes.new} notas${result.notes.advance ? ` (${result.notes.advance} notas avanzaron)` : ''}`,
          device: opts.device
        },
        tx
      )
      return result
    },
    { timeout: 180_000, maxWait: 30_000 }
  )

  // Que todas las pantallas recarguen ya con todo guardado
  changes.notify('*')
  return { ...summary, savedCopy }
}
