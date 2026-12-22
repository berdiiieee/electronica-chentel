import type { ReactElement } from 'react'
import { TriangleAlert } from 'lucide-react'

/** Une una lista en español: ["a","b","c"] → "a, b y c" */
function joinEs(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/**
 * Explica por qué el botón de guardar está desactivado, en lugar de dejarlo
 * gris sin decir nada.
 */
export function MissingFields({ missing }: Readonly<{ missing: string[] }>): ReactElement | null {
  if (missing.length === 0) return null
  return (
    <p className="flex items-center gap-2 text-base font-medium text-warning" role="status">
      <TriangleAlert className="size-5 shrink-0" aria-hidden />
      Falta: {joinEs(missing)}
    </p>
  )
}
