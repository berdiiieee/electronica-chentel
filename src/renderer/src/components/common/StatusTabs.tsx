import type { ReactElement } from 'react'
import { cn } from '@/lib/utils'

export interface TabOption<T extends string> {
  value: T
  label: string
}

/** Pestañas grandes con conteo (Notas, Productos, Partes). */
export function StatusTabs<T extends string>({
  tabs,
  value,
  onChange,
  counts,
  label
}: Readonly<{
  tabs: readonly TabOption<T>[]
  value: T
  onChange: (next: T) => void
  /** Conteo de cada pestaña; sin él no se muestra el numerito */
  counts?: Partial<Record<T, number>> | null
  label: string
}>): ReactElement {
  return (
    <div role="tablist" aria-label={label} className="flex gap-2 border-b border-border">
      {tabs.map((t) => {
        const active = value === t.value
        const n = counts?.[t.value]
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cn(
              '-mb-px flex cursor-pointer items-center gap-2 border-b-[3px] px-4 py-3 text-lg font-semibold transition-colors',
              active
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t.label}
            {n !== undefined && (
              <span
                className={cn(
                  'min-w-8 rounded-full px-2 py-0.5 text-center text-base font-bold',
                  active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground'
                )}
              >
                {n}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
