import type { NoteItem, Prisma } from '@prisma/client'
import type { Tx } from '../lib/prisma'
import { badRequest, notFound } from '../lib/errors'
import { codeOf, LIVE, refreshNote } from './notes'

/** Quitar un aparato de una nota y recuperarlo desde la Papelera, con su misma letra. */

interface Saved {
  item: NoteItem
  /** Las piezas de Partes que se usaron en él */
  partUses: string[]
}

/** Lo saca de la nota y lo guarda. Falta refreshNote. */
export async function saveRemoved(tx: Tx, itemId: string, device: string): Promise<void> {
  const { partUses, ...item } = await tx.noteItem.findUniqueOrThrow({
    where: { id: itemId },
    include: { partUses: { select: { id: true } } }
  })
  const saved: Saved = { item, partUses: partUses.map((u) => u.id) }
  await tx.removedItem.create({
    data: {
      id: item.id,
      noteId: item.noteId,
      letter: item.letter,
      data: JSON.stringify(saved),
      deletedBy: device
    }
  })
  await tx.noteItem.delete({ where: { id: itemId } })
}

/** Lo regresa a su nota. Devuelve su código (ID-1012-B). */
export async function restoreRemoved(tx: Tx, id: string): Promise<string> {
  const row = await tx.removedItem.findUnique({ where: { id }, include: { note: true } })
  if (!row) throw notFound('Ese aparato ya no está en la Papelera')
  if (row.note.deletedAt)
    throw badRequest(
      `Su nota también está en la Papelera: primero recupera ${row.note.ticketNumber}`
    )
  const { item, partUses } = JSON.parse(row.data) as Saved
  const { repairedById, originalItemId, noticeMessageId, ...rest } = item
  // Lo que mientras tanto se borró ya no se puede enlazar
  const [technician, original, message] = await Promise.all([
    repairedById ? tx.technician.count({ where: { id: repairedById } }) : 0,
    originalItemId ? tx.noteItem.count({ where: { id: originalItemId } }) : 0,
    noticeMessageId ? tx.whatsAppMessage.count({ where: { id: noticeMessageId } }) : 0
  ])
  await tx.noteItem.create({
    data: {
      ...rest,
      repairedById: technician ? repairedById : null,
      originalItemId: original ? originalItemId : null,
      noticeMessageId: message ? noticeMessageId : null
    }
  })
  await tx.partUse.updateMany({
    where: { id: { in: partUses }, noteItemId: null },
    data: { noteItemId: id }
  })
  await tx.removedItem.delete({ where: { id } })
  await refreshNote(tx, row.noteId)
  return codeOf(row.note, row)
}

/** Para la Papelera: los de notas que siguen (los de notas borradas regresan con su nota) */
export async function listRemoved(tx: Tx): Promise<
  {
    id: string
    code: string
    clientName: string
    item: Pick<NoteItem, 'deviceType' | 'brand' | 'model'>
    deletedAt: Date
    deletedBy: string | null
  }[]
> {
  const rows = await tx.removedItem.findMany({
    where: { note: LIVE },
    orderBy: { deletedAt: 'desc' },
    include: { note: { include: { client: { select: { name: true } } } } }
  } satisfies Prisma.RemovedItemFindManyArgs)
  return rows.map((r) => {
    const { deviceType, brand, model } = (JSON.parse(r.data) as Saved).item
    return {
      id: r.id,
      code: codeOf(r.note, r),
      clientName: r.note.clientName || r.note.client.name,
      item: { deviceType, brand, model },
      deletedAt: r.deletedAt,
      deletedBy: r.deletedBy
    }
  })
}
