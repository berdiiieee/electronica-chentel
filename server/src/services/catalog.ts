import prisma, { type Tx } from '../lib/prisma'
import { normalizeText } from '../lib/text'
import { ACCESSORIES, GENERAL_ACCESSORIES } from '../db/catalog-data'
import { listHidden, type SuggestionList } from './hidden-suggestions'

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

/** "Cargador, Control" → ["Cargador", "Control"] (sin vacíos ni repetidos) */
export function splitList(text: string | null | undefined): string[] {
  const out: string[] = []
  for (const part of (text ?? '').split(',')) {
    const value = part.trim()
    if (value && !out.some((o) => normalizeText(o) === normalizeText(value))) out.push(value)
  }
  return out
}

/**
 * Lo que suele dejar el cliente con este aparato: lo que más se ha escrito antes va primero
 * y luego lo del catálogo. Lo escrito una sola vez (por ejemplo "2 controles y la base")
 * no se sugiere hasta que se repite.
 */
async function accessorySuggestions(
  deviceType: string | null,
  typed: string,
  removed: Set<string>
): Promise<string[]> {
  const defaults = (deviceType && ACCESSORIES[deviceType]) || GENERAL_ACCESSORIES
  const rows = await prisma.noteItem.findMany({
    where: {
      deviceType: deviceType ?? typed.trim(),
      accessories: { not: null },
      note: { deletedAt: null }
    },
    select: { accessories: true },
    orderBy: { createdAt: 'desc' },
    take: 500
  })
  const counts = new Map<string, { label: string; count: number; order: number }>()
  defaults.forEach((label, order) => counts.set(normalizeText(label), { label, count: 0, order }))
  for (const row of rows) {
    for (const label of splitList(row.accessories)) {
      const key = normalizeText(label)
      const current = counts.get(key)
      if (current) current.count += 1
      else counts.set(key, { label, count: 1, order: Number.MAX_SAFE_INTEGER })
    }
  }
  for (const key of removed) counts.delete(key)
  return [...counts.values()]
    .filter((x) => x.order !== Number.MAX_SAFE_INTEGER || x.count >= 2)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map((x) => x.label.charAt(0).toLocaleUpperCase('es-MX') + x.label.slice(1))
    .slice(0, 12)
}

interface DeviceSuggestions {
  brands: string[]
  defects: string[]
  accessories: string[]
}

/**
 * Lo que se sugiere para un aparato: sus marcas y fallas (primero las que más notas usan y
 * después alfabéticamente) y lo que suelen dejar con él. Lo que se quitó de alguna lista con
 * clic derecho no sale; viene aparte (`hidden`) para poder regresarlo.
 */
export async function getSuggestions(
  deviceTypeInput: string
): Promise<DeviceSuggestions & { deviceType: string | null; hidden: DeviceSuggestions }> {
  const found = await findDeviceType(deviceTypeInput)
  const removed = await listHidden(found?.name ?? deviceTypeInput)
  const namesIn = (list: SuggestionList): string[] =>
    removed.filter((h) => h.list === list).map((h) => h.name)
  const hidden: DeviceSuggestions = {
    brands: namesIn('brand'),
    defects: namesIn('defect'),
    accessories: namesIn('accessory')
  }
  const keys = (names: string[]): Set<string> => new Set(names.map(normalizeText))
  const accessories = await accessorySuggestions(
    found?.name ?? null,
    deviceTypeInput,
    keys(hidden.accessories)
  )
  if (!found) return { deviceType: null, brands: [], defects: [], accessories, hidden }

  const type = await prisma.deviceType.findUnique({
    where: { id: found.id },
    include: { brands: true, defects: true }
  })

  const itemFilter = { deviceType: found.name, note: { deletedAt: null } }
  const [brandUsage, defectUsage] = await Promise.all([
    prisma.noteItem.groupBy({ by: ['brand'], where: itemFilter, _count: { _all: true } }),
    prisma.noteItem.groupBy({ by: ['defect'], where: itemFilter, _count: { _all: true } })
  ])

  const rank = (
    catalog: string[],
    usage: { label: string; count: number }[],
    hiddenNames: string[]
  ): string[] => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const name of catalog) counts.set(normalizeText(name), { label: name, count: 0 })
    for (const u of usage) {
      const key = normalizeText(u.label)
      if (!key) continue
      const current = counts.get(key)
      if (current) current.count += u.count
      else counts.set(key, { label: u.label.trim(), count: u.count })
    }
    for (const key of keys(hiddenNames)) counts.delete(key)
    return [...counts.values()]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es'))
      .map((x) => x.label)
  }

  return {
    deviceType: found.name,
    brands: rank(
      type?.brands.map((b) => b.name) ?? [],
      brandUsage.map((u) => ({ label: u.brand, count: u._count._all })),
      hidden.brands
    ),
    defects: rank(
      type?.defects.map((d) => d.name) ?? [],
      defectUsage.map((u) => ({ label: u.defect, count: u._count._all })),
      hidden.defects
    ),
    accessories,
    hidden
  }
}
