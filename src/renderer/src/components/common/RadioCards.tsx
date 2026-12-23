import type { ReactElement } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface RadioCardOption<T extends string> {
  value: T
  label: string
  /** Explicación corta debajo del nombre */
  hint?: string
  icon?: LucideIcon
}

/**
 * Elegir una opción entre varias, como tarjetas con su circulito. Es el mismo
 * estilo en todo el programa (impresora, forma de imprimir, diseño de etiqueta…).
 */
export function RadioCards<T extends string>({
  options,
  value,
  onChange,
  label,
  columns = 1
}: Readonly<{
  options: readonly RadioCardOption<T>[]
  value: T | null
  onChange: (value: T) => void
  label: string
  /** Cuántas por renglón */
  columns?: 1 | 2 | 3
}>): ReactElement {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('grid gap-2', columns === 2 && 'grid-cols-2', columns === 3 && 'grid-cols-3')}
    >
      {options.map((o) => {
        const checked = value === o.value
        const Icon = o.icon
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
              checked
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-border bg-card text-foreground hover:border-[#9ca3af] hover:bg-accent'
            )}
          >
            <span
              className={cn(
                'size-5 shrink-0 rounded-full border-2',
                checked ? 'border-[6px] border-primary' : 'border-input'
              )}
              aria-hidden
            />
            {Icon && <Icon className="size-5 shrink-0" aria-hidden />}
            <span className="min-w-0">
              <span className="block text-base font-semibold">{o.label}</span>
              {o.hint && <span className="block text-sm text-muted-foreground">{o.hint}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}
