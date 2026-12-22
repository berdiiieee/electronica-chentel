import { type Tx } from '../lib/prisma'

export const TICKET_COUNTER = 'ticket'

export function formatTicket(seq: number): string {
  return `ID-${String(seq).padStart(4, '0')}`
}

/**
 * Siguiente folio. El contador solo avanza: aunque se borre una nota, su
 * número nunca se vuelve a usar. Debe llamarse dentro de una transacción.
 */
export async function nextTicket(tx: Tx): Promise<{ ticketSeq: number; ticketNumber: string }> {
  const counter = await tx.counter.upsert({
    where: { name: TICKET_COUNTER },
    create: { name: TICKET_COUNTER, value: 1 },
    update: { value: { increment: 1 } }
  })
  return { ticketSeq: counter.value, ticketNumber: formatTicket(counter.value) }
}
