import prisma, { type Tx } from '../lib/prisma'

/** Deja constancia de una acción importante (borrar, recuperar, entregar, etc.). */
export async function audit(
  entry: {
    action: string
    entity: string
    entityId?: string | null
    summary: string
    device: string
  },
  tx: Tx = prisma
): Promise<void> {
  await tx.auditLog.create({
    data: {
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      summary: entry.summary.slice(0, 500),
      device: entry.device
    }
  })
}
