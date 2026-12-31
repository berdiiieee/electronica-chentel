import { Prisma } from '@prisma/client'
import prisma, { type Tx } from '../lib/prisma'
import { notFound } from '../lib/errors'
import { itemCode, noteSearchText, summarizeNoteStatus } from '../lib/note-status'
import { warrantyNow } from './warranty-chain'

/** Lo que comparten todas las pantallas de una nota: leerla, nombrar sus aparatos y resumirla. */

export const LIVE = { deletedAt: null }

export const technicianSelect = { select: { id: true, name: true } } as const

const detailInclude = {
  client: {
    include: {
      phones: {
        orderBy: { createdAt: 'asc' },
        select: { id: true, phone: true, phoneCountry: true }
      }
    }
  },
  receivedBy: technicianSelect,
  items: {
    orderBy: [{ position: 'asc' }, { letter: 'asc' }],
    include: {
      repairedBy: technicianSelect,
      warranty: true,
      // Piezas de Partes usadas en este aparato ("Usé…" con su ID)
      partUses: {
        orderBy: { createdAt: 'asc' },
        select: { id: true, partName: true, quantity: true, unitCost: true, createdAt: true }
      },
      originalItem: {
        select: {
          id: true,
          letter: true,
          note: { select: { id: true, ticketNumber: true, _count: { select: { items: true } } } }
        }
      },
      warrantyItems: {
        where: { note: LIVE },
        select: {
          id: true,
          letter: true,
          status: true,
          defect: true,
          note: { select: { id: true, ticketNumber: true, createdAt: true } }
        }
      }
    }
  },
  originalNote: { select: { id: true, ticketNumber: true, status: true, createdAt: true } },
  warrantyNotes: {
    where: LIVE,
    select: { id: true, ticketNumber: true, status: true, createdAt: true },
    orderBy: { createdAt: 'desc' }
  },
  whatsappMessages: { orderBy: { createdAt: 'desc' } }
} satisfies Prisma.ServiceNoteInclude

export type NoteWithItems = Prisma.ServiceNoteGetPayload<{
  include: { client: true; items: { include: { warranty: true } } }
}>
export type Item = NoteWithItems['items'][number]

export function deviceLabel(item: {
  deviceType?: string | null
  brand?: string | null
  model?: string | null
}): string {
  return [item.deviceType, item.brand, item.model].filter((v) => v && v.trim()).join(' ')
}

export function money(value: Prisma.Decimal | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return Number(value).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}

/** Une nombres como se dice en español: "A", "A y B", "A, B y C". */
export function joinSpanish(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`
}

export async function findLiveNote(id: string, tx: Tx = prisma): Promise<NoteWithItems> {
  const note = await tx.serviceNote.findFirst({
    where: { id, ...LIVE },
    include: {
      client: true,
      items: { orderBy: [{ position: 'asc' }, { letter: 'asc' }], include: { warranty: true } }
    }
  })
  if (!note) throw notFound('Nota no encontrada')
  return note
}

export function findItem(note: NoteWithItems, itemId: string): Item {
  const item = note.items.find((i) => i.id === itemId)
  if (!item) throw notFound('Ese aparato no está en la nota')
  return item
}

export function codeOf(
  note: { ticketNumber: string; items: unknown[] },
  item: { letter: string }
): string {
  return itemCode(note.ticketNumber, item.letter, note.items.length)
}

/**
 * Recalcula lo que la nota resume de sus aparatos (estado, fecha de entrega y
 * texto de búsqueda). Va dentro de la misma transacción que el cambio.
 */
export async function refreshNote(tx: Tx, noteId: string): Promise<void> {
  const note = await tx.serviceNote.findUniqueOrThrow({
    where: { id: noteId },
    include: { items: { orderBy: [{ position: 'asc' }, { letter: 'asc' }] } }
  })
  const status = summarizeNoteStatus(note.items)
  const lastDelivered = note.items
    .map((i) => i.deliveredAt)
    .filter((d): d is Date => !!d)
    .sort((a, b) => b.getTime() - a.getTime())[0]
  await tx.serviceNote.update({
    where: { id: noteId },
    data: {
      status,
      deliveredAt: status === 'delivered' ? (lastDelivered ?? new Date()) : null,
      searchText: noteSearchText(note.ticketNumber, note.items)
    }
  })
}

export async function loadDetail(id: string): Promise<unknown> {
  const note = await prisma.serviceNote.findFirst({
    where: { id, ...LIVE },
    include: detailInclude
  })
  if (!note) throw notFound('Nota no encontrada')
  // Con reingresos, la garantía que vale es la de su última entrega
  const items = await Promise.all(
    note.items.map(async (item) => ({ ...item, warrantyNow: await warrantyNow(item) }))
  )
  return { ...note, items }
}
