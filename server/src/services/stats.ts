import prisma from '../lib/prisma'
import { computeStats, type Stats } from '../lib/stats'
import type { Range } from '../lib/shop'

const LIVE = { deletedAt: null }
const num = (d: unknown): number => Number(d)
const numOrNull = (d: unknown): number | null => (d === null || d === undefined ? null : Number(d))

/** Lee lo necesario de la base y hace las cuentas (son unos miles de filas a lo mucho). */
export async function loadStats(range: Range, now: Date = new Date()): Promise<Stats> {
  const [items, products, parts, uses, deposits] = await Promise.all([
    prisma.noteItem.findMany({
      where: { note: LIVE },
      select: {
        status: true,
        declined: true,
        deviceType: true,
        finalCost: true,
        estimatedCost: true,
        readyAt: true,
        deliveredAt: true,
        notifiedAt: true,
        remindedAt: true,
        abandonedAt: true,
        originalItemId: true,
        repairedBy: { select: { name: true } },
        note: { select: { date: true } },
        partUses: { select: { quantity: true, unitCost: true } }
      }
    }),
    prisma.product.findMany({
      where: LIVE,
      select: {
        id: true,
        description: true,
        purchasePrice: true,
        originalQuantity: true,
        quantity: true,
        partsCost: true,
        expectedPrice: true,
        status: true,
        createdAt: true,
        sales: { select: { quantity: true, unitPrice: true, soldAt: true } }
      }
    }),
    prisma.part.findMany({
      where: LIVE,
      select: {
        origin: true,
        purchasePrice: true,
        quantity: true,
        createdAt: true,
        uses: { select: { quantity: true } }
      }
    }),
    prisma.partUse.findMany({
      select: { quantity: true, unitCost: true, createdAt: true, noteItemId: true }
    }),
    prisma.serviceNote.findMany({
      where: { ...LIVE, deposit: { not: null }, depositAt: { not: null } },
      select: {
        deposit: true,
        depositAt: true,
        depositUsedAt: true,
        date: true,
        items: { select: { status: true, deliveredAt: true } }
      }
    })
  ])

  return computeStats(
    {
      deposits: deposits.map((n) => ({
        amount: num(n.deposit),
        at: n.depositAt as Date,
        usedAt: n.depositUsedAt,
        receivedAt: n.date,
        waiting: n.items.some(
          (i) => i.status === 'completed' || (i.status === 'unrepairable' && !i.deliveredAt)
        )
      })),
      items: items.map((i) => ({
        status: i.status,
        declined: i.declined,
        deviceType: i.deviceType,
        technician: i.repairedBy?.name ?? null,
        finalCost: numOrNull(i.finalCost),
        estimatedCost: numOrNull(i.estimatedCost),
        receivedAt: i.note.date,
        readyAt: i.readyAt,
        deliveredAt: i.deliveredAt,
        notifiedAt: i.notifiedAt,
        remindedAt: i.remindedAt,
        abandonedAt: i.abandonedAt,
        warranty: !!i.originalItemId,
        uses: i.partUses.map((u) => ({ quantity: u.quantity, unitCost: numOrNull(u.unitCost) }))
      })),
      products: products.map((p) => ({
        id: p.id,
        description: p.description,
        purchasePrice: num(p.purchasePrice),
        originalQuantity: p.originalQuantity,
        quantity: p.quantity,
        partsCost: num(p.partsCost),
        expectedPrice: numOrNull(p.expectedPrice),
        status: p.status,
        createdAt: p.createdAt,
        sales: p.sales.map((s) => ({
          quantity: s.quantity,
          unitPrice: num(s.unitPrice),
          soldAt: s.soldAt
        }))
      })),
      parts: parts.map((p) => ({
        origin: p.origin,
        purchasePrice: numOrNull(p.purchasePrice),
        quantity: p.quantity,
        used: p.uses.reduce((s, u) => s + u.quantity, 0),
        createdAt: p.createdAt
      })),
      uses: uses.map((u) => ({
        quantity: u.quantity,
        unitCost: numOrNull(u.unitCost),
        createdAt: u.createdAt,
        linked: !!u.noteItemId
      }))
    },
    range,
    now
  )
}
