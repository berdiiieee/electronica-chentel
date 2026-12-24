import type { ReactElement } from 'react'
import { cn } from '@/lib/utils'

/** Color de cada pestaña: el mismo significado en todo el programa */
export type TabTone = 'neutral' | 'amber' | 'blue' | 'emerald' | 'rose' | 'gray'

const TONES: Record<TabTone, { idle: string; active: string; count: string }> = {
  neutral: {
    idle: 'border-border',
    active: 'border-foreground bg-secondary',
    count: 'bg-foreground text-background'
  },
  amber: {
    idle: 'border-amber-300',
    active: 'border-amber-500 bg-amber-50',
    count: 'bg-amber-500 text-white'
  },
  blue: {
    idle: 'border-blue-300',
    active: 'border-blue-600 bg-blue-50',
    count: 'bg-blue-600 text-white'
  },
  emerald: {
    idle: 'border-emerald-300',
    active: 'border-emerald-600 bg-emerald-50',
    count: 'bg-emerald-600 text-white'
  },
  rose: {
    idle: 'border-rose-300',
    active: 'border-rose-600 bg-rose-50',
    count: 'bg-rose-600 text-white'
  },
  gray: {
    idle: 'border-gray-300',
    active: 'border-gray-500 bg-gray-100',
    count: 'bg-gray-500 text-white'
  }
}

export interface TabOption<T extends string> {
  value: T
  label: string
  /** Lo que se lee cuando la ventana es chica y el nombre completo no cabe en un renglón */
  short?: string
  tone?: TabTone
  /** Texto al pasar el mouse */
  title?: string
}

/**
 * Pestañas grandes con conteo, como tarjetas de color (Notas, Productos, Partes).
 * Siempre en 5 columnas para que tengan el mismo tamaño en todas las pantallas.
 */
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
    <div className="@container/tabs">
      <div role="tablist" aria-label={label} className="grid grid-cols-5 gap-3">
        {tabs.map((t) => {
          const active = value === t.value
          const tone = TONES[t.tone ?? 'neutral']
          const n = counts?.[t.value]
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={n != null ? `${t.label}: ${n}` : t.label}
              title={t.title ?? (t.short && t.label)}
              onClick={() => onChange(t.value)}
              className={cn(
                // Si el nombre y el conteo no caben juntos (letra grande), el conteo va abajo
                'flex cursor-pointer flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl border-2 px-3.5 py-3 text-left text-base font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 @min-[88rem]/tabs:px-4 @min-[88rem]/tabs:text-lg',
                active
                  ? cn(tone.active, 'font-bold text-foreground')
                  : cn(
                      tone.idle,
                      'bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
                    )
              )}
            >
              {t.short ? (
                <>
                  <span className="hidden @min-[78rem]/tabs:inline">{t.label}</span>
                  <span className="@min-[78rem]/tabs:hidden">{t.short}</span>
                </>
              ) : (
                t.label
              )}
              {n != null && (
                <span
                  className={cn(
                    'min-w-10 rounded-full px-2.5 py-0.5 text-center text-base font-bold',
                    // En cero va en gris: no alarmar cuando no hay nada
                    n > 0 ? tone.count : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {n}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
