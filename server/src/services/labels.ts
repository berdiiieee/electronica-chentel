import prisma from '../lib/prisma'
import { nameOf } from '../lib/client-names'
import { labelSchema, type LabelData } from '../lib/label-data'
import { itemCode, parseNoteCode } from '../lib/note-status'
import type { SavedLabel } from '@prisma/client'

/** Cuántas se recuerdan en total (decisión del usuario, 23 dic 2026) */
export const KEEP_LABELS = 5

export interface SavedLabelView {
  id: string
  printedAt: Date
  label: LabelData
}

const NEWEST_FIRST = [{ printedAt: 'desc' as const }, { id: 'desc' as const }]

function view(row: SavedLabel): SavedLabelView | null {
  try {
    const parsed = labelSchema.safeParse(JSON.parse(row.data))
    return parsed.success ? { id: row.id, printedAt: row.printedAt, label: parsed.data } : null
  } catch {
    return null
  }
}

export async function listLabels(): Promise<SavedLabelView[]> {
  const rows = await prisma.savedLabel.findMany({ orderBy: NEWEST_FIRST, take: KEEP_LABELS })
  return rows.map(view).filter((v) => v !== null)
}

/**
 * Recuerda una etiqueta que se acaba de imprimir. Si es igual a una guardada, solo pasa a
 * ser la primera. Las que ya no caben se borran de verdad (pueden traer una contraseña).
 */
export async function saveLabel(label: LabelData): Promise<SavedLabelView[]> {
  const data = JSON.stringify(label)
  await prisma.$transaction(async (tx) => {
    await tx.savedLabel.deleteMany({ where: { kind: label.kind, data } })
    await tx.savedLabel.create({ data: { kind: label.kind, data, printedAt: new Date() } })
    const old = await tx.savedLabel.findMany({
      orderBy: NEWEST_FIRST,
      skip: KEEP_LABELS,
      select: { id: true }
    })
    if (old.length) await tx.savedLabel.deleteMany({ where: { id: { in: old.map((o) => o.id) } } })
  })
  return listLabels()
}

export async function forgetLabel(id: string): Promise<SavedLabelView[]> {
  await prisma.savedLabel.deleteMany({ where: { id } })
  return listLabels()
}

/** Lo que dice la etiqueta de un aparato de una nota */
export interface NoteLabel {
  code: string
  clientName: string
  phone: string | null
  device: string
  defect: string
  date: Date
}

/**
 * La nota que tiene ese ID, para sugerir sus datos al hacer una etiqueta a mano: un renglón
 * por aparato ("1012") o solo el de la letra ("1012-B"). Vacío si no hay ninguna; null si lo
 * escrito no es el ID de una nota ("CARGADOR 3"). Son los mismos datos que en la etiqueta de
 * la nota (src/main/device-label.ts → labelsForNote).
 */
export async function noteLabels(code: string): Promise<NoteLabel[] | null> {
  const wanted = parseNoteCode(code)
  if (!wanted) return null
  const note = await prisma.serviceNote.findFirst({
    where: { ticketSeq: wanted.seq, deletedAt: null },
    select: {
      ticketNumber: true,
      date: true,
      contactPhone: true,
      clientName: true,
      client: { select: { name: true, phone: true } },
      items: {
        orderBy: { position: 'asc' },
        select: { letter: true, deviceType: true, brand: true, model: true, defect: true }
      }
    }
  })
  if (!note) return []
  return note.items
    .filter((i) => !wanted.letter || i.letter === wanted.letter)
    .map((i) => ({
      code: itemCode(note.ticketNumber, i.letter, note.items.length),
      clientName: nameOf(note),
      phone: note.contactPhone || note.client.phone,
      device: [i.deviceType, i.brand, i.model].filter((v) => v?.trim()).join(' '),
      defect: i.defect,
      date: note.date
    }))
}
