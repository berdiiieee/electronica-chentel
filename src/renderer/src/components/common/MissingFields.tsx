import type { ReactElement } from 'react'
import { ListChecks } from 'lucide-react'
import { joinEs } from '@/lib/format'

/**
 * Explica por qué el botón de guardar está desactivado, en lugar de dejarlo
 * gris sin decir nada. Va en gris, no en color de alerta: es lo que falta llenar,
 * no un error (antes regañaba desde que se abría el diálogo).
 */
export function MissingFields({ missing }: Readonly<{ missing: string[] }>): ReactElement | null {
  if (missing.length === 0) return null
  return (
    <p
      className="flex items-center gap-2 text-base text-muted-foreground"
      role="status"
      data-missing
    >
      <ListChecks className="size-5 shrink-0" aria-hidden />
      <span>
        Para guardar falta: <span className="font-semibold text-foreground">{joinEs(missing)}</span>
      </span>
    </p>
  )
}
