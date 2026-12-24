import { normalizeText } from './text'

/** Así llegaron del programa anterior los clientes que no tenían nombre */
export const NO_NAME = 'Sin nombre'

/** Dos nombres son el mismo aunque cambien los acentos, las mayúsculas o los espacios. */
const same = (a: string, b: string): boolean => normalizeText(a) === normalizeText(b)

/**
 * El nombre que se guarda en la nota: solo si es distinto al de la ficha (vino su hijo y dio el
 * teléfono de ella).
 */
export function noteName(typed: string | null | undefined, clientName: string): string | null {
  const name = typed?.trim()
  return name && !same(name, clientName) ? name : null
}

/** Junta los otros nombres sin repetir y sin el nombre principal; uno por línea. */
export function mergeNames(name: string, current: string | null, more: string[]): string | null {
  const out: string[] = []
  for (const line of [...(current ?? '').split('\n'), ...more]) {
    const t = line.trim()
    if (!t || t === NO_NAME || same(t, name) || out.some((o) => same(o, t))) continue
    out.push(t)
  }
  return out.length ? out.join('\n') : null
}

/** A nombre de quién está la nota: de quien trajo el equipo o, si no se dijo otro, del cliente. */
export const nameOf = (note: { clientName: string | null; client: { name: string } }): string =>
  note.clientName || note.client.name
