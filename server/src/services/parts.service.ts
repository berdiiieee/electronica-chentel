import prisma from '../lib/prisma'
import { Prisma, type Part } from '@prisma/client'
import { badRequest } from '../lib/errors'
import { itemCode, parseNoteCode } from '../lib/note-status'
import { onlyDigits } from '../lib/text'
import { formatTicket } from './ticket'

const LIVE = { deletedAt: null }
const partInclude = {
  sourceProduct: { select: { id: true, description: true, deletedAt: true } },
  // Los últimos usos, para "Ver detalle" (en qué equipo se usó)
  uses: {
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      quantity: true,
      createdAt: true,
      noteItem: {
        select: {
          letter: true,
          note: { select: { id: true, ticketNumber: true, _count: { select: { items: true } } } }
        }
      }
    }
  }
} satisfies Prisma.PartInclude
export type PartWithProduct = Prisma.PartGetPayload<{ include: typeof partInclude }>

export function listParts(filters: { origin?: string } = {}): Promise<PartWithProduct[]> {
  return prisma.part.findMany({
    where: filters.origin ? { origin: filters.origin, ...LIVE } : LIVE,
    orderBy: { createdAt: 'desc' },
    include: partInclude
  })
}

export function getPart(id: string): Promise<PartWithProduct | null> {
  return prisma.part.findFirst({
    where: { id, ...LIVE },
    include: partInclude
  })
}

export function createPart(data: Prisma.PartUncheckedCreateInput): Promise<Part> {
  return prisma.part.create({ data })
}

export function updatePart(
  id: string,
  data: Prisma.PartUncheckedUpdateInput
): Promise<PartWithProduct> {
  return prisma.part.update({ where: { id }, data, include: partInclude })
}

/** Manda la parte a la Papelera. */
export function deletePart(id: string, device: string): Promise<Part> {
  return prisma.part.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: device } })
}

/**
 * "1012", "ID-1012", "1012-B" o "1012b" → el aparato de esa nota. Si la nota tiene varios
 * aparatos hay que decir cuál (la letra).
 */
export async function findItemByCode(code: string): Promise<{ id: string; code: string }> {
  const wanted = parseNoteCode(code)
  if (!wanted) throw badRequest('Escribe el ID del equipo, por ejemplo 1012 o 1012-B')
  const { seq, letter } = wanted
  const note = await prisma.serviceNote.findFirst({
    where: { ticketSeq: seq, ...LIVE },
    select: {
      ticketNumber: true,
      items: { select: { id: true, letter: true }, orderBy: { letter: 'asc' } }
    }
  })
  if (!note) throw badRequest(`No hay ninguna nota ${formatTicket(seq)}`)
  if (!letter) {
    if (note.items.length === 1) return { id: note.items[0].id, code: note.ticketNumber }
    const number = onlyDigits(note.ticketNumber)
    const options = note.items.map((i) => `${number}-${i.letter}`).join(' o ')
    throw badRequest(`${note.ticketNumber} tiene ${note.items.length} aparatos: escribe ${options}`)
  }
  const item = note.items.find((i) => i.letter === letter)
  if (!item) throw badRequest(`${note.ticketNumber} no tiene aparato ${letter}`)
  return { id: item.id, code: itemCode(note.ticketNumber, letter, note.items.length) }
}

/**
 * "Usé 3": descuenta de las compras en el orden dado (la pantalla manda primero las
 * compradas y la más vieja) y guarda cada uso con su costo. Todo o nada: si no alcanzan,
 * no se descuenta ninguna.
 */
export function consumeParts(input: {
  partIds: string[]
  quantity: number
  noteItemId: string | null
  device: string
}): Promise<{ useIds: string[]; parts: PartWithProduct[] }> {
  return prisma.$transaction(async (tx) => {
    const found = await tx.part.findMany({ where: { id: { in: input.partIds }, ...LIVE } })
    const ordered = input.partIds
      .map((id) => found.find((p) => p.id === id))
      .filter((p): p is Part => !!p && p.quantity > 0)
    const available = ordered.reduce((sum, p) => sum + p.quantity, 0)
    if (available === 0) throw badRequest('Esta parte ya está agotada')
    if (input.quantity > available) {
      throw badRequest(available === 1 ? 'Solo queda 1 pieza' : `Solo quedan ${available} piezas`)
    }
    let left = input.quantity
    const useIds: string[] = []
    const touched: string[] = []
    for (const part of ordered) {
      if (left === 0) break
      const take = Math.min(left, part.quantity)
      const next = part.quantity - take
      await tx.part.update({
        where: { id: part.id },
        data: { quantity: next, status: next > 0 ? 'available' : 'out_of_stock' }
      })
      const use = await tx.partUse.create({
        data: {
          partId: part.id,
          partName: part.name,
          quantity: take,
          unitCost: part.purchasePrice,
          noteItemId: input.noteItemId,
          device: input.device
        }
      })
      useIds.push(use.id)
      touched.push(part.id)
      left -= take
    }
    const parts = await tx.part.findMany({ where: { id: { in: touched } }, include: partInclude })
    return { useIds, parts }
  })
}

/** "Deshacer": regresa las piezas a su compra y borra esos usos. */
export function undoPartUses(useIds: string[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const uses = await tx.partUse.findMany({ where: { id: { in: useIds } } })
    let restored = 0
    for (const use of uses) {
      if (use.partId) {
        const part = await tx.part.findUnique({ where: { id: use.partId } })
        if (part) {
          const next = part.quantity + use.quantity
          await tx.part.update({
            where: { id: part.id },
            data: { quantity: next, status: next > 0 ? 'available' : 'out_of_stock' }
          })
        }
      }
      await tx.partUse.delete({ where: { id: use.id } })
      restored += use.quantity
    }
    return restored
  })
}
