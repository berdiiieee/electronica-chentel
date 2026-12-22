import prisma from '../lib/prisma'

/**
 * Busca un tipo de aparato por nombre o sinónimo (sin importar mayúsculas).
 * Devuelve el nombre oficial si existe, o null.
 */
export async function resolveDeviceTypeName(input: string): Promise<string | null> {
  const name = input.trim()
  if (!name) return null
  const type = await prisma.deviceType.findFirst({
    where: {
      OR: [
        { name: { equals: name, mode: 'insensitive' } },
        { synonyms: { some: { name: { equals: name, mode: 'insensitive' } } } }
      ]
    },
    select: { name: true }
  })
  return type?.name ?? null
}

/**
 * Asegura que el tipo de aparato, la marca y la falla existan en el catálogo
 * para que aparezcan como sugerencia la próxima vez. Devuelve el nombre oficial
 * del tipo de aparato (resolviendo sinónimos como "cel" → "Smartphone").
 */
export async function ensureCatalogEntries(
  deviceTypeInput: string | null | undefined,
  brandInput: string | null | undefined,
  defectInput: string | null | undefined
): Promise<string | null> {
  const typed = deviceTypeInput?.trim()
  if (!typed) return null

  let type = await prisma.deviceType.findFirst({
    where: {
      OR: [
        { name: { equals: typed, mode: 'insensitive' } },
        { synonyms: { some: { name: { equals: typed, mode: 'insensitive' } } } }
      ]
    }
  })
  if (!type) {
    type = await prisma.deviceType.create({ data: { name: typed } })
  }

  const brand = brandInput?.trim()
  if (brand) {
    const exists = await prisma.deviceBrand.findFirst({
      where: { deviceTypeId: type.id, name: { equals: brand, mode: 'insensitive' } }
    })
    if (!exists) {
      await prisma.deviceBrand.create({ data: { name: brand, deviceTypeId: type.id } })
    }
  }

  const defect = defectInput?.trim()
  if (defect) {
    const exists = await prisma.deviceDefect.findFirst({
      where: { deviceTypeId: type.id, name: { equals: defect, mode: 'insensitive' } }
    })
    if (!exists) {
      await prisma.deviceDefect.create({ data: { name: defect, deviceTypeId: type.id } })
    }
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
  const typeName = await resolveDeviceTypeName(deviceTypeInput)
  if (!typeName) return { deviceType: null, brands: [], defects: [] }

  const type = await prisma.deviceType.findUnique({
    where: { name: typeName },
    include: { brands: true, defects: true }
  })

  const [brandUsage, defectUsage] = await Promise.all([
    prisma.serviceNote.groupBy({
      by: ['brand'],
      where: { deviceType: { equals: typeName, mode: 'insensitive' } },
      _count: { _all: true }
    }),
    prisma.serviceNote.groupBy({
      by: ['defect'],
      where: { deviceType: { equals: typeName, mode: 'insensitive' } },
      _count: { _all: true }
    })
  ])

  const rank = (catalog: string[], usage: { key: string; count: number }[]): string[] => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const name of catalog) counts.set(name.toLowerCase(), { label: name, count: 0 })
    for (const u of usage) {
      const key = u.key.trim().toLowerCase()
      if (!key) continue
      const current = counts.get(key)
      if (current) current.count += u.count
      else counts.set(key, { label: u.key.trim(), count: u.count })
    }
    return [...counts.values()]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es'))
      .map((x) => x.label)
  }

  return {
    deviceType: typeName,
    brands: rank(
      type?.brands.map((b) => b.name) ?? [],
      brandUsage.map((u) => ({ key: u.brand, count: u._count._all }))
    ),
    defects: rank(
      type?.defects.map((d) => d.name) ?? [],
      defectUsage.map((u) => ({ key: u.defect, count: u._count._all }))
    )
  }
}
