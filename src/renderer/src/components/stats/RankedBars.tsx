import type { ReactElement } from 'react'
import { money0, type StatsGroup } from '@/lib/stats'
import { SERIES } from './MonthlyChart'

/**
 * Barras horizontales, de la más grande a la más chica, de un solo color (todo es de
 * reparaciones). El nombre lleva cuántos fueron; la punta, cuánto dinero.
 */
export function RankedBars({
  title,
  groups,
  countLabel,
  empty
}: Readonly<{
  title: string
  groups: StatsGroup[]
  /** "entregados", "aparatos" */
  countLabel: string
  empty: string
}>): ReactElement {
  const max = Math.max(0, ...groups.map((g) => g.amount))
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-lg font-semibold text-foreground">{title}</h3>
      {groups.length === 0 ? (
        <p className="text-base text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2.5" aria-label={title}>
          {groups.map((g) => {
            const pct = max > 0 ? (g.amount / max) * 100 : 0
            return (
              <li
                key={g.name}
                className="grid grid-cols-[minmax(0,11rem)_1fr] items-center gap-3"
                aria-label={`${g.name}: ${g.count} ${countLabel}, ${money0(g.amount)}`}
              >
                <span className="truncate text-base text-foreground" title={g.name}>
                  {g.name} <span className="text-muted-foreground tabular-nums">({g.count})</span>
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  {pct > 0 && (
                    <span
                      className="h-5 shrink-0 rounded-r-[4px]"
                      style={{
                        // Deja lugar para la cifra en la punta
                        width: `calc((100% - 6.5rem) * ${pct / 100})`,
                        minWidth: 4,
                        background: SERIES.repairs.color
                      }}
                      aria-hidden
                    />
                  )}
                  <span className="shrink-0 text-base font-semibold text-foreground tabular-nums">
                    {money0(g.amount)}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
