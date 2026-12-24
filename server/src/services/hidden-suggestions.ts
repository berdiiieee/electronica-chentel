import prisma from '../lib/prisma'
import { normalizeText } from '../lib/text'

/**
 * Listas de sugerencias de las que se puede quitar algo con clic derecho. Las de marca, falla y
 * accesorios son de cada aparato; las demás son una sola para todos.
 */
export const SUGGESTION_LISTS = [
  'device',
  'brand',
  'defect',
  'accessory',
  // Etiquetas de laptop / PC
  'model',
  'cpu',
  'ram',
  'storage',
  'os'
] as const
export type SuggestionList = (typeof SUGGESTION_LISTS)[number]

export const isByDevice = (list: SuggestionList): boolean =>
  list === 'brand' || list === 'defect' || list === 'accessory'

export interface HiddenName {
  list: SuggestionList
  name: string
}

/** Lo que se quitó: de las listas de un aparato o, sin decir cuál, de las que son para todos. */
export async function listHidden(device = ''): Promise<HiddenName[]> {
  const rows = await prisma.hiddenSuggestion.findMany({
    where: { deviceKey: normalizeText(device) },
    orderBy: { name: 'asc' },
    select: { list: true, name: true }
  })
  return rows as HiddenName[]
}

/** Quita algo de una lista (o lo regresa). Devuelve false si ya estaba así. */
export async function setHidden(
  target: { list: SuggestionList; device?: string; name: string },
  hidden: boolean
): Promise<boolean> {
  const key = {
    list: target.list,
    deviceKey: isByDevice(target.list) ? normalizeText(target.device) : '',
    nameKey: normalizeText(target.name)
  }
  if (!hidden) return (await prisma.hiddenSuggestion.deleteMany({ where: key })).count > 0
  const before = await prisma.hiddenSuggestion.count({ where: key })
  await prisma.hiddenSuggestion.upsert({
    where: { list_deviceKey_nameKey: key },
    create: { ...key, name: target.name },
    update: {}
  })
  return before === 0
}
