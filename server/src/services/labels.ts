import prisma from '../lib/prisma'
import { labelSchema, type LabelData } from '../lib/label-data'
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
