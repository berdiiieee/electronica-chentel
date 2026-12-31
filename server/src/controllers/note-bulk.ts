import { Request, Response } from 'express'
import { z } from 'zod'
import prisma, { type Tx } from '../lib/prisma'
import { badRequest } from '../lib/errors'
import { isItemClosed } from '../lib/note-status'
import { parse } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { hasDeposit } from '../services/deposit'
import { keepItem, unkeepProducts } from '../services/keep'
import { cancelNotices } from '../services/note-messages'
import { LIVE, refreshNote } from '../services/notes'
import { readItems, rememberUndo, restoreItems, runUndo } from '../services/undo'

const bulkSchema = z.object({
  noteIds: z.array(z.string()).min(1, 'Marca al menos una nota').max(500, 'Máximo 500 a la vez'),
  action: z.enum(['delivered', 'kept', 'trash']),
  /** Con "se quedaron": pasarlos a Mis productos como "En partes" */
  toProducts: z.boolean().default(false)
})

const DID = {
  delivered: 'ya se habían entregado',
  kept: 'se quedaron en el taller',
  trash: 'a la Papelera'
} as const

/** En el Historial, de 40 en 40 para que quepan todos los ID */
async function auditNotes(
  tx: Tx,
  action: string,
  tickets: string[],
  text: (list: string) => string,
  device: string
): Promise<void> {
  for (let i = 0; i < tickets.length; i += 40)
    await audit(
      { action, entity: 'note', summary: text(tickets.slice(i, i + 40).join(', ')), device },
      tx
    )
}

/**
 * Poner al corriente lo viejo de una sola vez (pestaña "+90 días"). "Ya se entregaron" usa el día
 * que quedó listo, o el que se recibió: sin garantía ni WhatsApp, y sin inflar lo cobrado hoy.
 */
export async function closeNotes(req: Request, res: Response): Promise<void> {
  const { noteIds, action, toProducts } = parse(bulkSchema, req.body)
  const device = deviceOf(req)

  const done = await prisma.$transaction(
    async (tx) => {
      const found = await tx.serviceNote.findMany({
        where: { id: { in: noteIds }, ...LIVE, status: { in: ['pending', 'completed'] } },
        include: {
          client: true,
          items: { orderBy: [{ position: 'asc' }, { letter: 'asc' }], include: { warranty: true } }
        },
        orderBy: { ticketSeq: 'asc' }
      })
      // Lo que alguien ya cerró en la otra PC se salta
      if (found.length === 0) throw badRequest('Esas notas ya no están pendientes')
      const ids = found.map((n) => n.id)
      const tickets = found.map((n) => n.ticketNumber)
      const many = tickets.length === 1 ? '1 nota' : `${tickets.length} notas`
      await auditNotes(
        tx,
        `bulk-${action}`,
        tickets,
        (list) => `${many} de más de 90 días, ${DID[action]}: ${list}`,
        device
      )
      if (action === 'trash') {
        await tx.serviceNote.updateMany({
          where: { id: { in: ids } },
          data: { deletedAt: new Date(), deletedBy: device }
        })
        return { ids, tickets }
      }

      const open = found.flatMap((note) =>
        note.items.filter((i) => !isItemClosed(i)).map((item) => ({ note, item }))
      )
      await cancelNotices(
        tx,
        open.map((o) => o.item)
      )
      const itemIds = open.map((o) => o.item.id)
      const before = await readItems(tx, itemIds)
      const products: string[] = []
      const deposits: string[] = []
      for (const { note, item } of open) {
        if (action === 'kept') {
          const id = await keepItem(tx, note, item, { toProducts })
          if (id) products.push(id)
          continue
        }
        const at = item.readyAt ?? note.date
        await tx.noteItem.update({
          where: { id: item.id },
          data: {
            status: item.status === 'unrepairable' ? 'unrepairable' : 'delivered',
            deliveredAt: at
          }
        })
        if (hasDeposit(note) && !deposits.includes(note.id)) {
          deposits.push(note.id)
          await tx.serviceNote.update({ where: { id: note.id }, data: { depositUsedAt: at } })
        }
      }
      for (const id of ids) await refreshNote(tx, id)
      return {
        ids,
        tickets,
        before,
        after: await readItems(tx, itemIds),
        products,
        deposits
      }
    },
    { timeout: 60_000 }
  )

  const undoId = rememberUndo(async (tx, by) => {
    let result = { alreadyNotified: false }
    if (done.before) {
      result = await restoreItems(tx, done.before, done.after)
      await tx.serviceNote.updateMany({
        where: { id: { in: done.deposits } },
        data: { depositUsedAt: null }
      })
      await unkeepProducts(tx, done.products)
    } else
      await tx.serviceNote.updateMany({
        where: { id: { in: done.ids } },
        data: { deletedAt: null, deletedBy: null }
      })
    await auditNotes(tx, 'undo', done.tickets, (list) => `Se deshizo “${DID[action]}”: ${list}`, by)
    return result
  })
  res.json({ count: done.ids.length, undoId })
}

/** "Deshacer" del aviso que sale al marcar algo */
export async function undoLast(req: Request, res: Response): Promise<void> {
  res.json(await runUndo(String(req.params.undoId), deviceOf(req)))
}
