import type { ReactElement } from 'react'
import { ListChecks } from 'lucide-react'
import { joinEs } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Explica por qué el botón de guardar está desactivado, en lugar de dejarlo
 * gris sin decir nada. Va en gris, no en color de alerta: es lo que falta llenar,
 * no un error (antes regañaba desde que se abría el diálogo). Con `onGo`, un clic aquí (o F9,
 * ver pressMain) pone el cursor en lo primero que falta.
 */
export function MissingFields({
  missing,
  onGo,
  className
}: Readonly<{ missing: string[]; onGo?: () => void; className?: string }>): ReactElement | null {
  if (missing.length === 0) return null
  const list = <span className="font-semibold text-foreground">{joinEs(missing)}</span>
  return (
    <p
      className={cn('flex items-center gap-2 text-base text-muted-foreground', className)}
      role="status"
      data-missing
    >
      <ListChecks className="size-5 shrink-0" aria-hidden />
      <span>
        Para guardar falta:{' '}
        {onGo ? (
          <button
            type="button"
            title="Ir a lo que falta"
            onClick={onGo}
            className="cursor-pointer text-left underline-offset-4 hover:underline"
          >
            {list}
          </button>
        ) : (
          list
        )}
      </span>
    </p>
  )
}
