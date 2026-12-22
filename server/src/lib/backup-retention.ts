/** Retención de respaldos (sin base de datos: se puede probar sola). */

function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return `${t.getUTCFullYear()}-W${Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)}`
}

/** Todo lo de las últimas 48 h se queda (por si el de la tarde ya trae un error). */
const KEEP_ALL_MS = 48 * 60 * 60_000

/**
 * Qué respaldos se quedan: todos los de las últimas 48 horas y, además, el más
 * nuevo de cada uno de los últimos 14 días, 8 semanas y 12 meses en que hubo
 * respaldo. `files` va del más nuevo al más viejo.
 */
export function selectToKeep(
  files: Array<{ name: string; date: Date }>,
  now: Date = new Date()
): Set<string> {
  const keep = new Set<string>()
  for (const f of files) if (now.getTime() - f.date.getTime() < KEEP_ALL_MS) keep.add(f.name)
  const rules: Array<[(d: Date) => string, number]> = [
    [(d) => d.toDateString(), 14],
    [isoWeek, 8],
    [(d) => `${d.getFullYear()}-${d.getMonth()}`, 12]
  ]
  for (const [bucketOf, limit] of rules) {
    const seen = new Set<string>()
    for (const f of files) {
      const bucket = bucketOf(f.date)
      if (seen.has(bucket)) continue
      if (seen.size >= limit) break
      seen.add(bucket)
      keep.add(f.name)
    }
  }
  return keep
}
