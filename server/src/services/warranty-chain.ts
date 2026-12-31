import type { Prisma, NoteItem, Warranty } from '@prisma/client'
import prisma, { type Tx } from '../lib/prisma'
import { isItemClosed, itemCode } from '../lib/note-status'

/**
 * La garantía de un aparato que ya regresó una o más veces. Vale siempre la de su ÚLTIMA entrega,
 * aunque sean menos días; mientras está otra vez en el taller no se puede abrir otra.
 */

const include = {
  warranty: true,
  note: { include: { _count: { select: { items: true } } } }
} satisfies Prisma.NoteItemInclude

type ChainItem = Prisma.NoteItemGetPayload<{ include: typeof include }>

export const chainCode = (i: ChainItem): string =>
  itemCode(i.note.ticketNumber, i.letter, i.note._count.items)

/** El aparato original y todos sus reingresos (sin los que están en la Papelera). */
export async function warrantyChain(tx: Tx, itemId: string): Promise<ChainItem[]> {
  let root = await tx.noteItem.findUniqueOrThrow({ where: { id: itemId }, include })
  const seen = new Set([root.id])
  while (root.originalItemId && !seen.has(root.originalItemId)) {
    const parent = await tx.noteItem.findUnique({ where: { id: root.originalItemId }, include })
    if (!parent) break
    seen.add(parent.id)
    root = parent
  }
  const chain = [root]
  const known = new Set([root.id])
  let level = [root.id]
  while (level.length > 0) {
    const next = await tx.noteItem.findMany({
      where: {
        originalItemId: { in: level },
        id: { notIn: [...known] },
        note: { deletedAt: null }
      },
      include
    })
    next.forEach((i) => known.add(i.id))
    chain.push(...next)
    level = next.map((i) => i.id)
  }
  return chain
}

/** El que está otra vez en el taller por garantía, o null */
export const inShopNow = (chain: ChainItem[]): ChainItem | null =>
  chain.find((i) => i.originalItemId && !i.note.deletedAt && !isItemClosed(i)) ?? null

/** Su última entrega con garantía, o null */
export const lastDelivery = (chain: ChainItem[]): ChainItem | null =>
  chain
    .filter((i) => i.status === 'delivered' && i.deliveredAt && i.warranty)
    .sort((a, b) => (b.deliveredAt?.getTime() ?? 0) - (a.deliveredAt?.getTime() ?? 0))[0] ?? null

/** Lo que la pantalla dice de la garantía de un aparato */
export interface WarrantyNow {
  /** De qué entrega es la que vale */
  itemId: string
  noteId: string
  code: string
  endDate: Date
  isActive: boolean
  /** Está otra vez en el taller por garantía */
  inShop: { itemId: string; noteId: string; code: string } | null
}

/** Solo para los que tienen reingresos: con una sola entrega, la garantía es la suya. */
export async function warrantyNow(
  item: Pick<NoteItem, 'id' | 'originalItemId'> & {
    warranty: Warranty | null
    warrantyItems: unknown[]
  }
): Promise<WarrantyNow | null> {
  if (!item.originalItemId && item.warrantyItems.length === 0) return null
  const chain = await warrantyChain(prisma, item.id)
  const last = lastDelivery(chain)
  if (!last?.warranty) return null
  const open = inShopNow(chain)
  return {
    itemId: last.id,
    noteId: last.noteId,
    code: chainCode(last),
    endDate: last.warranty.endDate,
    isActive: last.warranty.isActive,
    inShop: open && { itemId: open.id, noteId: open.noteId, code: chainCode(open) }
  }
}
