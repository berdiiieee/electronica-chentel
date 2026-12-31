import { randomUUID } from 'crypto'
import type { NoteItem } from '@prisma/client'
import prisma, { type Tx } from '../lib/prisma'
import { badRequest } from '../lib/errors'
import { audit } from './audit'
import { cancelNotices } from './note-messages'
import { refreshNote } from './notes'

/**
 * "Deshacer" de lo que se acaba de marcar. Se recuerda en memoria, solo un rato: es para
 * arrepentirse enseguida; después cada cosa tiene su propia forma de corregirse.
 */

export interface Undone {
  /** Al cliente ya le había llegado el WhatsApp */
  alreadyNotified: boolean
}
type Undo = (tx: Tx, device: string) => Promise<Undone>

const KEEP_MS = 10 * 60_000
const steps = new Map<string, { until: number; undo: Undo }>()

/** Recuerda cómo deshacer algo que ya se guardó. Devuelve el id que usa la pantalla. */
export function rememberUndo(undo: Undo): string {
  const now = Date.now()
  for (const [id, step] of steps) if (step.until < now) steps.delete(id)
  const id = randomUUID()
  steps.set(id, { until: now + KEEP_MS, undo })
  return id
}

export async function runUndo(id: string, device: string): Promise<Undone> {
  const step = steps.get(id)
  if (!step || step.until < Date.now()) throw badRequest('Ya no se puede deshacer')
  const done = await prisma.$transaction((tx) => step.undo(tx, device), { timeout: 60_000 })
  // Hasta que sí se deshizo: si falló, se puede volver a intentar
  steps.delete(id)
  return done
}

/** Lo que cambia al marcar un aparato: si después lo movió alguien más, ya no se deshace */
const MOVES = ['status', 'readyAt', 'deliveredAt', 'abandonedAt'] as const
/** Lo que se pudo corregir después a mano: eso se respeta */
const EDITS = ['workDone', 'finalCost', 'estimatedCost', 'repairedById'] as const
const NOTICE = ['declined', 'notifiedAt', 'noticeMessageId', 'remindedAt', 'reminderCount'] as const

const same = (a: unknown, b: unknown): boolean =>
  a === b || (a !== null && b !== null && String(a) === String(b))

const pick = <K extends keyof NoteItem>(item: NoteItem, keys: readonly K[]): Pick<NoteItem, K> =>
  Object.fromEntries(keys.map((k) => [k, item[k]])) as Pick<NoteItem, K>

export const readItems = (tx: Tx, ids: string[]): Promise<NoteItem[]> =>
  tx.noteItem.findMany({ where: { id: { in: ids } } })

/** Regresa los aparatos a como estaban. `after`: como quedaron con lo que se deshace. */
export async function restoreItems(tx: Tx, before: NoteItem[], after: NoteItem[]): Promise<Undone> {
  const now = await readItems(
    tx,
    before.map((i) => i.id)
  )
  const live = await tx.serviceNote.count({
    where: { id: { in: [...new Set(before.map((i) => i.noteId))] }, deletedAt: null }
  })
  if (live < new Set(before.map((i) => i.noteId)).size)
    throw badRequest('La nota está en la Papelera: ya no se puede deshacer')
  const rows = before.map((b) => ({
    b,
    a: after.find((i) => i.id === b.id),
    n: now.find((i) => i.id === b.id)
  }))
  let alreadyNotified = false
  for (const { b, a, n } of rows) {
    if (!a || !n || MOVES.some((k) => !same(a[k], n[k])))
      throw badRequest('El aparato ya cambió después de eso: ya no se puede deshacer')
    if (n.noticeMessageId && n.noticeMessageId !== b.noticeMessageId) {
      const message = await tx.whatsAppMessage.findUnique({ where: { id: n.noticeMessageId } })
      if (message?.status === 'sent') alreadyNotified = true
    }
  }
  // El aviso que no ha salido ya no sale
  await cancelNotices(
    tx,
    now.filter((n) => n.noticeMessageId !== before.find((b) => b.id === n.id)?.noticeMessageId)
  )
  for (const { b, a, n } of rows) {
    const edits = EDITS.filter((k) => same(a?.[k], n?.[k]))
    await tx.noteItem.update({
      where: { id: b.id },
      data: { ...pick(b, MOVES), ...pick(b, NOTICE), ...pick(b, edits) }
    })
  }
  for (const noteId of new Set(before.map((i) => i.noteId))) await refreshNote(tx, noteId)
  return { alreadyNotified }
}

/** Deshacer lo de un solo aparato (listo, sin arreglo o no quiso). `before`: como estaba. */
export async function rememberItemUndo(
  before: NoteItem[],
  code: string,
  what: string
): Promise<string> {
  const after = await readItems(
    prisma,
    before.map((i) => i.id)
  )
  return rememberUndo(async (tx, device) => {
    const result = await restoreItems(tx, before, after)
    await audit(
      {
        action: 'undo',
        entity: 'note',
        entityId: before[0].noteId,
        summary: `${code}: se deshizo “${what}”`,
        device
      },
      tx
    )
    return result
  })
}
