import prisma, { type Tx } from '../lib/prisma'
import { normalizeText } from '../lib/text'

/** Busca un tipo de aparato por nombre o sinónimo (sin importar acentos ni mayúsculas). */
export async function findDeviceType(
  input: string | null | undefined,
  tx: Tx = prisma
): Promise<{ id: string; name: string } | null> {
  const key = normalizeText(input)
  if (!key) return null
  return tx.deviceType.findFirst({
    where: { OR: [{ nameKey: key }, { synonyms: { some: { nameKey: key } } }] },
    select: { id: true, name: true }
  })
}

/** Nombre oficial del tipo de aparato ("cel" → "Smartphone"), o null si no existe. */
export async function resolveDeviceTypeName(input: string): Promise<string | null> {
  return (await findDeviceType(input))?.name ?? null
}

/**
 * Asegura que el aparato, la marca y la falla existan en el catálogo para que
 * aparezcan como sugerencia la próxima vez. Devuelve el nombre oficial del aparato.
 */
export async function ensureCatalogEntries(
  tx: Tx,
  deviceTypeInput: string | null | undefined,
  brandInput: string | null | undefined,
  defectInput: string | null | undefined
): Promise<string | null> {
  const typed = deviceTypeInput?.trim()
  if (!typed) return null

  let type = await findDeviceType(typed, tx)
  if (!type) {
    type = await tx.deviceType.create({
      data: { name: typed, nameKey: normalizeText(typed) },
      select: { id: true, name: true }
    })
  }

  const brand = brandInput?.trim()
  if (brand) {
    const nameKey = normalizeText(brand)
    await tx.deviceBrand.upsert({
      where: { deviceTypeId_nameKey: { deviceTypeId: type.id, nameKey } },
      create: { name: brand, nameKey, deviceTypeId: type.id },
      update: {}
    })
  }

  const defect = defectInput?.trim()
  if (defect) {
    const nameKey = normalizeText(defect)
    await tx.deviceDefect.upsert({
      where: { deviceTypeId_nameKey: { deviceTypeId: type.id, nameKey } },
      create: { name: defect, nameKey, deviceTypeId: type.id },
      update: {}
    })
  }

  return type.name
}

/**
 * Marcas y fallas de un tipo de aparato, ordenadas por cuántas notas las usan
 * (las más usadas primero) y después alfabéticamente.
 */
export async function getSuggestions(
  deviceTypeInput: string
): Promise<{ deviceType: string | null; brands: string[]; defects: string[] }> {
  const found = await findDeviceType(deviceTypeInput)
  if (!found) return { deviceType: null, brands: [], defects: [] }

  const type = await prisma.deviceType.findUnique({
    where: { id: found.id },
    include: { brands: true, defects: true }
  })

  const itemFilter = { deviceType: found.name, note: { deletedAt: null } }
  const [brandUsage, defectUsage] = await Promise.all([
    prisma.noteItem.groupBy({ by: ['brand'], where: itemFilter, _count: { _all: true } }),
    prisma.noteItem.groupBy({ by: ['defect'], where: itemFilter, _count: { _all: true } })
  ])

  const rank = (catalog: string[], usage: { label: string; count: number }[]): string[] => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const name of catalog) counts.set(normalizeText(name), { label: name, count: 0 })
    for (const u of usage) {
      const key = normalizeText(u.label)
      if (!key) continue
      const current = counts.get(key)
      if (current) current.count += u.count
      else counts.set(key, { label: u.label.trim(), count: u.count })
    }
    return [...counts.values()]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es'))
      .map((x) => x.label)
  }

  return {
    deviceType: found.name,
    brands: rank(
      type?.brands.map((b) => b.name) ?? [],
      brandUsage.map((u) => ({ label: u.brand, count: u._count._all }))
    ),
    defects: rank(
      type?.defects.map((d) => d.name) ?? [],
      defectUsage.map((u) => ({ label: u.defect, count: u._count._all }))
    )
  }
}
