import { normalizeText } from '@/lib/format'
import type { Part } from '@/types'

export interface PartGroup {
  key: string
  name: string
  /** Del más viejo al más nuevo */
  parts: Part[]
  total: number
  purchased: number
  /** De qué productos salieron y cuántas quedan de cada uno */
  fromProducts: { name: string; count: number }[]
}

/** Junta las partes con el mismo nombre (sin importar acentos ni mayúsculas). */
export function groupParts(parts: Part[]): PartGroup[] {
  const map = new Map<string, Part[]>()
  for (const p of parts) {
    const key = normalizeText(p.name).replace(/\s+/g, ' ')
    const list = map.get(key)
    if (list) list.push(p)
    else map.set(key, [p])
  }
  const groups: PartGroup[] = []
  for (const [key, list] of map) {
    const sorted = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const from = new Map<string, number>()
    for (const p of sorted) {
      if (p.origin !== 'from_product' || p.quantity === 0) continue
      const name = p.sourceProduct?.description ?? 'un producto borrado'
      from.set(name, (from.get(name) ?? 0) + p.quantity)
    }
    groups.push({
      key,
      name: sorted[0].name,
      parts: sorted,
      total: sorted.reduce((acc, p) => acc + p.quantity, 0),
      purchased: sorted
        .filter((p) => p.origin === 'purchased')
        .reduce((acc, p) => acc + p.quantity, 0),
      fromProducts: [...from].map(([name, count]) => ({ name, count }))
    })
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/**
 * En qué orden se descuentan las piezas con "Usé…": primero las compradas (las de un
 * producto se pueden necesitar para "Regresar de partes"), y de cada tipo la más vieja.
 */
export function partsToUse(group: PartGroup): Part[] {
  const withStock = group.parts.filter((p) => p.quantity > 0)
  return [
    ...withStock.filter((p) => p.origin === 'purchased'),
    ...withStock.filter((p) => p.origin !== 'purchased')
  ]
}

/** "3 compradas · 2 de “Laptop HP”" */
export function originLine(group: PartGroup): string {
  const parts: string[] = []
  if (group.purchased > 0)
    parts.push(`${group.purchased} comprada${group.purchased === 1 ? '' : 's'}`)
  for (const f of group.fromProducts) {
    // Si la parte se llama igual que el producto, no repetir el nombre
    const same = normalizeText(f.name) === normalizeText(group.name)
    parts.push(same ? `${f.count} de un producto mandado a partes` : `${f.count} de “${f.name}”`)
  }
  return parts.join(' · ')
}
