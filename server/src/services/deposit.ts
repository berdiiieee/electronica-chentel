import type { Tx } from '../lib/prisma'
import { isItemClosed } from '../lib/note-status'
import { audit } from './audit'
import { money, type NoteWithItems } from './notes'

/** Hay un anticipo que no se ha descontado ni regresado */
export const hasDeposit = (note: Pick<NoteWithItems, 'deposit' | 'depositUsedAt'>): boolean =>
  !!note.deposit && Number(note.deposit) > 0 && !note.depositUsedAt

/** Ya no queda nada que entregar: el anticipo no se va a descontar */
export const nothingLeft = (note: NoteWithItems, except?: string): boolean =>
  note.items.every((i) => i.id === except || isItemClosed(i))

/** Se le regresó el anticipo al cliente: sale de lo cobrado el día de hoy. */
export async function returnDeposit(tx: Tx, note: NoteWithItems, device: string): Promise<void> {
  await tx.serviceNote.update({
    where: { id: note.id },
    data: { depositUsedAt: new Date(), depositReturned: true }
  })
  await audit(
    {
      action: 'deposit-return',
      entity: 'note',
      entityId: note.id,
      summary: `${note.ticketNumber}: se regresó el anticipo de ${money(note.deposit)}`,
      device
    },
    tx
  )
}
