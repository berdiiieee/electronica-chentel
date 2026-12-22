/** Fecha del respaldo según su nombre (chentel-AAAA-MM-DD_HHMMSS.chbk). */
export function dateFromName(name: string): Date | null {
  const m = /^chentel-(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})?(?:-(\d+))?\.chbk$/.exec(name)
  if (!m) return null
  // El sufijo -2, -3… suma milisegundos para que el orden siga siendo correcto
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0), +(m[7] ?? 0))
}
