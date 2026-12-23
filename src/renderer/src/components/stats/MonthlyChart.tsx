import { useEffect, useRef, useState, type ReactElement } from 'react'
import { cn } from '@/lib/utils'
import { money0, monthName, signedMoney0, type StatsMonth } from '@/lib/stats'

/**
 * Colores de la gráfica (revisados con el validador de paletas: se distinguen también
 * con daltonismo). El naranja tiene poco contraste con el blanco, por eso hay leyenda y
 * "Ver como tabla". El texto nunca va en estos colores.
 */
export const SERIES = {
  repairs: { label: 'Reparaciones', color: '#257de0' },
  products: { label: 'Ventas de productos', color: '#f47230' }
} as const

const HEIGHT = 260
const M = { top: 12, right: 8, bottom: 30, left: 72 }
const BAR_MAX = 24
const GAP = 2
const RADIUS = 4

/** Escala "bonita": 0, 5,000, 10,000… con unas 4 líneas. */
function ticksFor(max: number): number[] {
  if (max <= 0) return [0]
  const rough = max / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((s) => s >= rough) ?? 10 * pow
  const ticks: number[] = []
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v)
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step)
  return ticks
}

function tickText(v: number, compact: boolean): string {
  if (!compact || v === 0) return money0(v)
  const k = v / 1000
  return `$${k.toLocaleString('es-MX', { maximumFractionDigits: 1 })} mil`
}

/** Rectángulo con las esquinas de arriba redondeadas (el extremo del dato) y la base recta. */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h, w / 2)
  return [
    `M${x},${y + h}`,
    `V${y + rr}`,
    `Q${x},${y} ${x + rr},${y}`,
    `H${x + w - rr}`,
    `Q${x + w},${y} ${x + w},${y + rr}`,
    `V${y + h}`,
    'Z'
  ].join(' ')
}

export function MonthlyChart({
  months,
  highlight,
  onPick
}: Readonly<{
  months: StatsMonth[]
  /** Meses del periodo elegido (los demás se ven más claros) */
  highlight: Set<string>
  onPick: (month: string) => void
}>): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [asTable])

  const totals = months.map((m) => m.repairs + m.products)
  const max = Math.max(0, ...totals)
  const ticks = ticksFor(max)
  const top = ticks[ticks.length - 1] || 1
  const compact = top >= 10_000
  const plotW = Math.max(0, width - M.left - M.right)
  const plotH = HEIGHT - M.top - M.bottom
  const band = plotW / months.length
  const barW = Math.min(BAR_MAX, band * 0.6)
  const y = (v: number): number => M.top + plotH - (v / top) * plotH
  const empty = max === 0
  const hovered = hover === null ? null : months[hover]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {(['repairs', 'products'] as const).map((k) => (
          <span key={k} className="flex items-center gap-2 text-base text-foreground">
            <span
              className="inline-block size-3.5 rounded-[3px]"
              style={{ background: SERIES[k].color }}
              aria-hidden
            />
            {SERIES[k].label}
          </span>
        ))}
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className="ml-auto cursor-pointer rounded-md px-2 py-1 text-base font-medium text-foreground underline underline-offset-4 hover:bg-accent"
        >
          {asTable ? 'Ver como gráfica' : 'Ver como tabla'}
        </button>
      </div>

      {asTable ? (
        <MonthsTable months={months} />
      ) : (
        <div ref={box} className="relative" style={{ height: HEIGHT }}>
          {empty && (
            <p className="absolute inset-0 flex items-center justify-center text-base text-muted-foreground">
              Todavía no hay cobros ni ventas en estos 12 meses.
            </p>
          )}
          {width > 0 && (
            <svg
              width={width}
              height={HEIGHT}
              role="group"
              aria-label="Lo que entró cada mes, de los últimos 12 meses"
              className="block overflow-visible"
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={M.left}
                    x2={width - M.right}
                    y1={Math.round(y(t)) + 0.5}
                    y2={Math.round(y(t)) + 0.5}
                    stroke="var(--color-border)"
                    strokeWidth={1}
                  />
                  <text
                    x={M.left - 10}
                    y={y(t)}
                    textAnchor="end"
                    dominantBaseline="middle"
                    className="fill-muted-foreground text-sm tabular-nums"
                  >
                    {tickText(t, compact)}
                  </text>
                </g>
              ))}
              {months.map((m, i) => {
                const cx = M.left + band * i + band / 2
                const x = cx - barW / 2
                const repH = (m.repairs / top) * plotH
                const prodH = (m.products / top) * plotH
                const base = M.top + plotH
                const dim = highlight.size > 0 && !highlight.has(m.month)
                const showYear = i === 0 || m.month.endsWith('-01')
                const label = `${monthName(m.month)}: reparaciones ${money0(m.repairs)}, ventas ${money0(m.products)}. Ver ese mes`
                // El extremo redondeado va en el segmento de arriba; entre los dos, 2 px de aire
                const prodTop = base - repH - (repH > 0 && prodH > 0 ? GAP : 0) - prodH
                return (
                  <g
                    key={m.month}
                    role="button"
                    tabIndex={0}
                    aria-label={label}
                    className="cursor-pointer outline-none focus-visible:[&>rect:first-child]:stroke-ring"
                    onPointerEnter={() => setHover(i)}
                    onPointerLeave={() => setHover((h) => (h === i ? null : h))}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover((h) => (h === i ? null : h))}
                    onClick={() => onPick(m.month)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onPick(m.month)
                      }
                    }}
                  >
                    {/* Zona para el ratón: toda la columna del mes, más grande que la barra */}
                    <rect
                      x={M.left + band * i}
                      y={M.top}
                      width={band}
                      height={plotH}
                      rx={6}
                      fill={hover === i ? 'var(--color-secondary)' : 'transparent'}
                      strokeWidth={2}
                    />
                    <g opacity={dim ? 0.35 : 1}>
                      {repH > 0 && (
                        <path
                          d={
                            prodH > 0
                              ? `M${x},${base} V${base - repH} H${x + barW} V${base} Z`
                              : topRounded(x, base - repH, barW, repH, RADIUS)
                          }
                          fill={SERIES.repairs.color}
                        />
                      )}
                      {prodH > 0 && (
                        <path
                          d={topRounded(x, prodTop, barW, prodH, RADIUS)}
                          fill={SERIES.products.color}
                        />
                      )}
                    </g>
                    <text
                      x={cx}
                      y={HEIGHT - 12}
                      textAnchor="middle"
                      className={cn(
                        'text-sm',
                        highlight.has(m.month)
                          ? 'fill-foreground font-semibold'
                          : 'fill-muted-foreground'
                      )}
                    >
                      {monthName(m.month, 'short')}
                      {showYear ? ` ${m.month.slice(2, 4)}` : ''}
                    </text>
                  </g>
                )
              })}
            </svg>
          )}
          {hovered && hover !== null && (
            <Tooltip month={hovered} left={M.left + band * hover + band / 2} width={width} />
          )}
        </div>
      )}
      <p className="text-sm text-muted-foreground">Haz clic en un mes para ver sus cuentas.</p>
    </div>
  )
}

function Tooltip({
  month,
  left,
  width
}: Readonly<{ month: StatsMonth; left: number; width: number }>): ReactElement {
  const total = month.repairs + month.products
  // A media gráfica (arriba la puede tapar la barra del periodo) y sin salirse por las orillas
  const flip = left > width - 260
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute top-20 z-[5] min-w-52 rounded-lg border border-border bg-card px-3 py-2.5 text-base whitespace-nowrap shadow-lg"
      style={flip ? { right: width - left + 16 } : { left: left + 16 }}
    >
      <p className="mb-1 font-semibold text-foreground">{monthName(month.month)}</p>
      {(['repairs', 'products'] as const).map((k) => (
        <p key={k} className="flex items-center gap-2">
          <span
            className="inline-block h-0.5 w-3 rounded"
            style={{ background: SERIES[k].color }}
            aria-hidden
          />
          <span className="font-semibold text-foreground tabular-nums">{money0(month[k])}</span>
          <span className="text-sm text-muted-foreground">{SERIES[k].label}</span>
        </p>
      ))}
      <p className="mt-1 border-t border-border pt-1 text-sm text-muted-foreground">
        Entró <span className="font-semibold text-foreground">{money0(total)}</span>
      </p>
    </div>
  )
}

/** La misma información en tabla (para leer cifras exactas, o si no se distinguen los colores). */
function MonthsTable({ months }: Readonly<{ months: StatsMonth[] }>): ReactElement {
  const th = 'px-3 py-2 text-right text-sm font-semibold text-muted-foreground'
  const td = 'px-3 py-2 text-right tabular-nums'
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-base">
        <thead className="bg-secondary/60">
          <tr>
            <th className={cn(th, 'text-left')}>Mes</th>
            <th className={th}>Reparaciones</th>
            <th className={th}>Ventas</th>
            <th className={th}>Entró</th>
            <th className={th}>Compras</th>
            <th className={th}>Entró menos compras</th>
          </tr>
        </thead>
        <tbody>
          {[...months].reverse().map((m) => {
            const total = m.repairs + m.products
            const net = total - m.spent
            return (
              <tr key={m.month} className="border-t border-border">
                <td className="px-3 py-2 font-medium">{monthName(m.month)}</td>
                <td className={td}>{money0(m.repairs)}</td>
                <td className={td}>{money0(m.products)}</td>
                <td className={cn(td, 'font-semibold')}>{money0(total)}</td>
                <td className={td}>{money0(m.spent)}</td>
                <td className={cn(td, net < 0 && 'text-destructive')}>{signedMoney0(net)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
