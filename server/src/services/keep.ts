import type { Tx } from '../lib/prisma'
import { buildSearchText } from '../lib/text'
import { codeOf, deviceLabel, type Item, type NoteWithItems } from './notes'

/**
 * No lo recogieron: el aparato sale de los pendientes. Con `toProducts` entra a Mis productos
 * "En partes" (de ahí se puede regresar a la venta) y devuelve su id. Falta refreshNote.
 */
export async function keepItem(
  tx: Tx,
  note: NoteWithItems,
  item: Item,
  { reason, toProducts }: { reason?: string | null; toProducts: boolean }
): Promise<string | null> {
  await tx.noteItem.update({
    where: { id: item.id },
    data: { status: 'abandoned', abandonedAt: new Date() }
  })
  if (!toProducts) return null
  const code = codeOf(note, item)
  const label = deviceLabel(item) || 'Aparato'
  const why = reason ? ` (${reason})` : ''
  const details = `Se quedó en el taller: ${code}${why}. Falla: ${item.defect}`
  const notes = `A partes: no lo recogieron${why}`
  const product = await tx.product.create({
    data: {
      description: label,
      detailsOnPurchase: details,
      // No costó nada: lo que se saque es ganancia
      purchasePrice: 0,
      quantity: 0,
      originalQuantity: 1,
      partsQuantity: 1,
      status: 'scrapped',
      notes,
      searchText: buildSearchText(label, details, notes)
    }
  })
  await tx.part.create({
    data: {
      name: label,
      quantity: 1,
      origin: 'from_product',
      sourceProductId: product.id,
      purchasePrice: 0,
      reason: `No lo recogieron (${code})`,
      status: 'available'
    }
  })
  return product.id
}

/** Al deshacer: quita de Mis productos lo que entró, salvo que ya se haya usado o vendido. */
export async function unkeepProducts(tx: Tx, productIds: string[]): Promise<void> {
  const untouched = await tx.product.findMany({
    where: {
      id: { in: productIds },
      status: 'scrapped',
      quantity: 0,
      partsQuantity: 1,
      sales: { none: {} }
    },
    select: { id: true, parts: { select: { quantity: true, _count: { select: { uses: true } } } } }
  })
  const ids = untouched
    .filter(
      (p) => p.parts.length === 1 && p.parts[0].quantity === 1 && p.parts[0]._count.uses === 0
    )
    .map((p) => p.id)
  await tx.part.deleteMany({ where: { sourceProductId: { in: ids } } })
  await tx.product.deleteMany({ where: { id: { in: ids } } })
}
