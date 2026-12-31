import { Request, Response } from 'express'
import { z } from 'zod'
import prisma, { type Tx } from '../lib/prisma'
import { badRequest } from '../lib/errors'
import { parse } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { hasDeposit, nothingLeft, returnDeposit } from '../services/deposit'
import {
  codeOf,
  findItem,
  findLiveNote,
  loadDetail,
  money,
  refreshNote,
  type Item,
  type NoteWithItems
} from '../services/notes'
import { chainCode, warrantyChain } from '../services/warranty-chain'

/** Corregir lo que se hizo por error: regresar una entrega y el anticipo que se devolvió. */

const undoSchema = z.object({
  itemIds: z.array(z.string()).min(1, 'Elige qué aparato no se entregó')
})

/** El aviso de "entregado" se escribe junto con la entrega: es el que salió en ese minuto */
const NOTICE_WINDOW_MS = 60_000

const deliveredNotice = (noteId: string, at: Date): object => ({
  serviceNoteId: noteId,
  kind: 'delivered',
  createdAt: { gte: at, lte: new Date(at.getTime() + NOTICE_WINDOW_MS) }
})

/** Ya entró por garantía después de esa entrega: primero hay que quitar esa nota. */
async function rejectIfCameBack(tx: Tx, note: NoteWithItems, item: Item): Promise<void> {
  const at = item.deliveredAt as Date
  const later = (await warrantyChain(tx, item.id)).filter(
    (i) => i.id !== item.id && i.originalItemId && i.note.createdAt >= at
  )
  if (later.length > 0)
    throw badRequest(
      `${codeOf(note, item)} ya entró por garantía. Primero manda ${later.map(chainCode).join(' y ')} a la Papelera`
    )
}

/**
 * "Se entregó por error": el aparato vuelve a donde estaba, sin garantía y sin contar como
 * entregado. El precio se conserva y el anticipo regresa si se descontó en esa misma entrega.
 */
export async function undoDeliver(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const { itemIds } = parse(undoSchema, req.body)
  const { alreadyNotified } = await prisma.$transaction(async (tx) => {
    const note = await findLiveNote(noteId, tx)
    const items = [...new Set(itemIds)].map((id) => findItem(note, id))
    const stillHere = items.find((i) => !i.deliveredAt)
    if (stillHere) throw badRequest(`${codeOf(note, stillHere)} no se ha entregado`)
    for (const item of items) await rejectIfCameBack(tx, note, item)

    for (const item of items) {
      await tx.warranty.deleteMany({ where: { noteItemId: item.id } })
      await tx.noteItem.update({
        where: { id: item.id },
        data: {
          deliveredAt: null,
          // Se entregó sin haberlo marcado como listo: vuelve al taller
          status:
            item.status === 'unrepairable'
              ? 'unrepairable'
              : item.readyAt || item.notifiedAt
                ? 'completed'
                : 'pending'
        }
      })
    }

    const undone = new Set(items.map((i) => i.id))
    const times = [...new Set(items.map((i) => (i.deliveredAt as Date).getTime()))]
    // El anticipo se descontó en esa entrega y ya no queda nada entregado en ella
    const used = note.depositReturned ? undefined : note.depositUsedAt?.getTime()
    const giveBack =
      used !== undefined &&
      times.includes(used) &&
      !note.items.some((i) => !undone.has(i.id) && i.deliveredAt?.getTime() === used)
    if (giveBack)
      await tx.serviceNote.update({ where: { id: noteId }, data: { depositUsedAt: null } })

    // El aviso de entregado que no ha salido ya no sale
    let sent = 0
    for (const time of times) {
      const where = deliveredNotice(noteId, new Date(time))
      await tx.whatsAppMessage.updateMany({
        where: { ...where, status: 'pending' },
        data: {
          status: 'failed',
          errorMessage: 'Se canceló antes de salir',
          dismissedAt: new Date()
        }
      })
      sent += await tx.whatsAppMessage.count({ where: { ...where, status: 'sent' } })
    }
    await refreshNote(tx, noteId)
    await audit(
      {
        action: 'undo-deliver',
        entity: 'note',
        entityId: noteId,
        summary: `${items
          .map((i) => `${codeOf(note, i)} (${money(i.finalCost) ?? 'sin precio'})`)
          .join(
            ', '
          )}: se había marcado como entregado por error${giveBack ? `; vuelve el anticipo de ${money(note.deposit)}` : ''}`,
        device: deviceOf(req)
      },
      tx
    )
    return { alreadyNotified: sent > 0 }
  })
  res.json({ note: await loadDetail(noteId), alreadyNotified })
}

/** "Ya se le regresó el anticipo": cuando se canceló y ya no queda nada que entregar. */
export async function depositReturned(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  await prisma.$transaction(async (tx) => {
    const note = await findLiveNote(noteId, tx)
    if (!hasDeposit(note)) throw badRequest('Esta nota no tiene un anticipo por regresar')
    if (!nothingLeft(note))
      throw badRequest('Todavía hay aparatos por entregar: ahí se descuenta el anticipo')
    await returnDeposit(tx, note, deviceOf(req))
  })
  res.json(await loadDetail(noteId))
}
