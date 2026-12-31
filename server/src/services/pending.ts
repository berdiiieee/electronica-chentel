/** Pendientes del taller: la cuenta de la barra de Notas y el filtro de cada uno de sus botones. */
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma'
import { isItemClosed } from '../lib/note-status'
import { countShop, type Range, type ShopCount } from '../lib/shop'

/** open: todo lo que falta | repair: por reparar | notify: listo sin avisar | pickup: no ha pasado */
export const PENDING_KINDS = ['open', 'repair', 'notify', 'pickup'] as const
export type PendingKind = (typeof PENDING_KINDS)[number]

const WAITING: Prisma.NoteItemWhereInput = {
  OR: [{ status: 'completed' }, { status: 'unrepairable', deliveredAt: null }]
}

/** Lo mismo que cuenta `countShop`, para la base (una prueba revisa que coincidan). */
const KIND_WHERE: Record<PendingKind, Prisma.NoteItemWhereInput> = {
  open: { OR: [{ status: 'pending' }, WAITING] },
  repair: { status: 'pending' },
  notify: { AND: [WAITING, { notifiedAt: null, remindedAt: null }] },
  pickup: {
    AND: [WAITING, { OR: [{ notifiedAt: { not: null } }, { remindedAt: { not: null } }] }]
  }
}

/** Las notas que tienen algún aparato así */
export function pendingWhere(kind: PendingKind): Prisma.ServiceNoteWhereInput {
  return { items: { some: KIND_WHERE[kind] } }
}

/** Notas recibidas (o entregadas) en el periodo; sin fechas, todas */
export function rangeWhere(
  range: Partial<Range>,
  field: 'date' | 'deliveredAt' = 'date'
): Prisma.ServiceNoteWhereInput {
  if (!range.from && !range.to) return {}
  return {
    [field]: {
      ...(range.from && { gte: range.from }),
      ...(range.to && { lt: range.to })
    }
  }
}

export interface Pending extends ShopCount {
  /** El que más lleva esperando de los que faltan */
  oldest: { noteId: string; ticketNumber: string; date: Date } | null
}

export async function loadPending(range: Range, now: Date = new Date()): Promise<Pending> {
  const items = await prisma.noteItem.findMany({
    where: { note: { deletedAt: null, ...rangeWhere(range) } },
    select: {
      status: true,
      deliveredAt: true,
      notifiedAt: true,
      remindedAt: true,
      note: { select: { id: true, ticketNumber: true, date: true } }
    },
    orderBy: { note: { date: 'asc' } }
  })
  const first = items.find((i) => !isItemClosed(i))?.note
  return {
    ...countShop(
      items.map((i) => ({ ...i, receivedAt: i.note.date })),
      range,
      now
    ),
    oldest: first ? { noteId: first.id, ticketNumber: first.ticketNumber, date: first.date } : null
  }
}
