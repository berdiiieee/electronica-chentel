import type { ReactElement } from 'react'
import { Loader2 } from 'lucide-react'

/**
 * Texto con el círculo que gira (se reduce a solo el círculo si no cabe). El contenedor
 * siempre existe para que el lector de pantalla anuncie cuando empieza algo.
 */
export function ActivityText({ text }: Readonly<{ text: string | null }>): ReactElement {
  return (
    <span aria-live="polite" className="flex items-center">
      {text && (
        <span
          title={text}
          className="flex items-center gap-1.5 px-1.5 text-sm font-semibold text-muted-foreground"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span className="hidden @min-[44rem]/header:inline">{text}</span>
          <span className="sr-only @min-[44rem]/header:hidden">{text}</span>
        </span>
      )}
    </span>
  )
}

/** La barrita de abajo del encabezado */
export function ActivityBar({ active }: Readonly<{ active: boolean }>): ReactElement | null {
  if (!active) return null
  return (
    <div className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden" aria-hidden>
      <div className="h-full w-1/2 origin-left animate-indeterminate rounded-full bg-primary" />
    </div>
  )
}
