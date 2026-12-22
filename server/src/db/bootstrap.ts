import prisma from '../lib/prisma'
import { normalizeText } from '../lib/text'
import { CATALOG } from './catalog-data'
import { TICKET_COUNTER } from '../services/ticket'

/**
 * Datos mínimos que necesita una base nueva: catálogo de aparatos y contador de
 * folios. Solo agrega lo que falta; nunca borra ni cambia lo existente.
 */
export async function bootstrapDatabase(): Promise<void> {
  await prisma.counter.upsert({
    where: { name: TICKET_COUNTER },
    create: { name: TICKET_COUNTER, value: 0 },
    update: {}
  })

  const hasCatalog = (await prisma.deviceType.count()) > 0
  if (!hasCatalog) await loadCatalog()
}

async function loadCatalog(): Promise<void> {
  const usedSynonyms = new Set<string>()
  for (const entry of CATALOG) {
    const nameKey = normalizeText(entry.name)
    const synonyms = uniqueBy(entry.synonyms, normalizeText).filter((s) => {
      const key = normalizeText(s)
      if (!key || key === nameKey || usedSynonyms.has(key)) return false
      usedSynonyms.add(key)
      return true
    })
    await prisma.deviceType.create({
      data: {
        name: entry.name,
        nameKey,
        synonyms: { create: synonyms.map((s) => ({ name: s, nameKey: normalizeText(s) })) },
        brands: {
          create: uniqueBy(entry.brands, normalizeText).map((b) => ({
            name: b,
            nameKey: normalizeText(b)
          }))
        },
        defects: {
          create: uniqueBy(entry.defects, normalizeText).map((d) => ({
            name: d,
            nameKey: normalizeText(d)
          }))
        }
      }
    })
  }
  console.log(`[bootstrap] Catálogo cargado: ${CATALOG.length} tipos de aparato`)
}

function uniqueBy(items: string[], keyOf: (s: string) => string): string[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const key = keyOf(item)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
