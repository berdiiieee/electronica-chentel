import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, KeyRound, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { InfoBar } from '@/components/common/InfoBar'
import { LoadError } from '@/components/common/LoadError'
import { MonthlyChart } from '@/components/stats/MonthlyChart'
import { RankedBars } from '@/components/stats/RankedBars'
import { pageClass } from '@/components/layout/page-layout'
import { api, isCancelledPin } from '@/lib/api'
import { useAdmin, useAdminKeepAlive } from '@/components/admin/admin-context'
import { DateButton, PeriodSteps } from '@/components/common/PeriodPicker'
import {
  fromDayKey,
  monthsInRange,
  periodName,
  periodRange,
  pickPeriod,
  PRESETS,
  rangeParams,
  type Period,
  type PresetPeriod
} from '@/lib/period'
import { daysText, money0, plural, signedMoney0, type Stats } from '@/lib/stats'
import { cn } from '@/lib/utils'

type LoadState = 'loading' | 'ready' | 'error' | 'pin'

const PERIOD_KEY = 'chentel-stats-period'

/** El último periodo que se eligió en esta PC; la primera vez, esta semana. */
function savedPeriod(): Period {
  const v = localStorage.getItem(PERIOD_KEY)
  return { kind: PRESETS.some((p) => p.value === v) ? (v as PresetPeriod) : 'week' }
}

export default function StatsPage(): ReactElement {
  const [period, setPeriod] = useState<Period>(savedPeriod)
  const [data, setData] = useState<Stats | null>(null)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const requestId = useRef(0)
  // Mientras se revisan los números, el permiso del encargado no se acaba
  useAdminKeepAlive(useAdmin().remainingMs > 0 && state === 'ready')
  // Las fechas se calculan una vez por elección (no cambian mientras se ve)
  const range = useMemo(() => periodRange(period), [period])

  const load = useCallback(async (): Promise<void> => {
    const id = ++requestId.current
    setState('loading')
    const q = new URLSearchParams(rangeParams(range))
    try {
      const stats = await api<Stats>(`/stats${q.size ? `?${q}` : ''}`)
      if (id !== requestId.current) return
      setData(stats)
      setState('ready')
    } catch (err) {
      if (id !== requestId.current) return
      if (isCancelledPin(err)) setState('pin')
      else {
        setError(err instanceof Error ? err.message : 'No se pudieron sacar las cuentas')
        setState('error')
      }
    }
  }, [range])

  useEffect(() => {
    const t = setTimeout(() => void load(), 0)
    return () => clearTimeout(t)
  }, [load])

  const highlight = useMemo(
    () =>
      data
        ? monthsInRange(
            data.months.map((m) => m.month),
            range
          )
        : new Set<string>(),
    [data, range]
  )

  // Lo elegido en el calendario o en la gráfica no se guarda: es para verlo un momento
  function choosePeriod(p: Period): void {
    setPeriod(p)
    if (p.kind !== 'picked') localStorage.setItem(PERIOD_KEY, p.kind)
  }

  const loading = state === 'loading'
  /** El periodo: todo lo de abajo cambia con él, también lo del taller */
  const periodBar = (
    <div className="sticky top-0 z-20 -mx-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-background/95 px-8 py-3 backdrop-blur">
      <ChoiceChips
        label="Periodo de las cuentas"
        options={PRESETS}
        value={period.kind === 'picked' ? null : period.kind}
        onChange={(v) => choosePeriod({ kind: v as PresetPeriod })}
      />
      <DateButton
        value={period}
        onChange={choosePeriod}
        active={period.kind === 'picked'}
        className="h-10 px-4"
      />
      {/* Qué fechas son, en su propio renglón, con flechas para ir al de antes */}
      <div className="flex basis-full items-center gap-2">
        <PeriodSteps value={period} onChange={choosePeriod}>
          <span className="text-lg font-bold text-foreground">{range.label}</span>
        </PeriodSteps>
        {loading && <Loader2 className="size-5 animate-spin" aria-label="Sacando las cuentas" />}
      </div>
    </div>
  )

  // Si las cuentas del periodo elegido no llegaron, no se dejan a la vista las de otro periodo
  if (!data || state === 'pin' || state === 'error') {
    return (
      <div className={pageClass('detail', 'gap-6')}>
        {data && periodBar}
        {state === 'pin' ? (
          <Notice
            icon={<KeyRound className="size-6" aria-hidden />}
            title="Las cuentas del negocio piden el PIN del encargado"
            action={
              <Button size="lg" data-main-key onClick={() => void load()}>
                Poner el PIN
              </Button>
            }
          />
        ) : state === 'error' ? (
          <LoadError error={error} onRetry={() => void load()} />
        ) : (
          <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Sacando las cuentas…
          </p>
        )}
      </div>
    )
  }

  const { repairs: r, shop, products: p, parts } = data

  return (
    <div className={pageClass('detail', 'gap-6')}>
      {periodBar}

      <div
        className={cn('flex flex-col gap-6 transition-opacity', loading && 'opacity-60')}
        aria-busy={loading}
      >
        <section aria-labelledby="st-shop" className="flex flex-col gap-3">
          <header>
            <h2 id="st-shop" className="text-xl font-bold text-foreground">
              En el taller
            </h2>
            <p className="text-base text-muted-foreground">
              De los aparatos que entraron en el periodo, lo que sigue sin entregar
            </p>
          </header>
          <div className="grid grid-cols-3 gap-4">
            <Tile label="En reparación" value={plural(shop.inRepair, 'aparato', 'aparatos')} />
            <Tile
              label="Listos, esperando al cliente"
              value={plural(shop.waiting, 'aparato', 'aparatos')}
              detail={
                shop.toNotify > 0
                  ? `${plural(shop.toNotify, 'listo', 'listos')} sin avisar`
                  : undefined
              }
            />
            <Tile
              label={pendingTitle(period)}
              value={plural(shop.open, 'aparato', 'aparatos')}
              detail={
                shop.received > 0
                  ? `de ${plural(shop.received, 'que entró', 'que entraron')}`
                  : 'No entró nada en este periodo'
              }
            />
          </div>
          {shop.old > 0 && (
            <p className="text-base text-muted-foreground">
              De esos, {plural(shop.old, 'lleva', 'llevan')} más de 90 días sin entregar
              {shop.oldValue > 0 && <> ({money0(shop.oldValue)})</>}: revísalos en la{' '}
              <Link
                to="/notes"
                state={{ tab: 'old' }}
                className="text-foreground underline underline-offset-4"
              >
                pestaña “+90 días”
              </Link>
              .
            </p>
          )}
        </section>

        <div className="grid grid-cols-3 gap-4">
          <Tile
            hero
            label="Cobrado en reparaciones"
            value={money0(r.collected)}
            detail={
              [
                r.averageTicket !== null && `${money0(r.averageTicket)} por aparato`,
                r.deposits > 0 && `${money0(r.deposits)} de anticipos`
              ]
                .filter(Boolean)
                .join(' · ') || undefined
            }
          />
          <Tile
            label="Aparatos entregados"
            value={plural(r.delivered + r.returnedUnrepaired, 'aparato', 'aparatos')}
            detail={r.returnedUnrepaired > 0 ? `${r.returnedUnrepaired} sin reparar` : undefined}
          />
          <Tile
            label="Por cobrar"
            value={money0(shop.waitingValue)}
            detail={
              shop.waiting > 0
                ? `Cuando pasen por ${shop.waiting === 1 ? 'el que está listo' : `los ${shop.waiting} listos`}${shop.waitingWithoutPrice > 0 ? ` · ${shop.waitingWithoutPrice} sin precio` : ''}`
                : 'No hay nada esperando al cliente'
            }
          />
        </div>

        <Card title="Reparaciones">
          {r.withoutCost > 0 && (
            <Warning>
              {plural(r.withoutCost, 'aparato se entregó', 'aparatos se entregaron')} sin costo
              final: no cuentan en lo cobrado. Ponles el costo en su nota (Más → Editar).
            </Warning>
          )}
          <dl className="grid grid-cols-2 gap-x-10 gap-y-1">
            <Row label="Aparatos recibidos">
              {r.received.toLocaleString('es-MX')}
              {r.cancelled > 0 && (
                <Muted> ({plural(r.cancelled, 'cancelado', 'cancelados')})</Muted>
              )}
            </Row>
            <Row label="Entregados ya arreglados">{r.delivered.toLocaleString('es-MX')}</Row>
            <Row label="Tiempo típico para tenerlo listo">{daysText(r.daysToReady)}</Row>
            <Row label="Tiempo típico en que lo recogen">{daysText(r.daysToPickup)}</Row>
            <Row label="Regresaron por garantía">
              {r.warrantyReturns.toLocaleString('es-MX')}
              {r.warrantyPartsCost > 0 && <Muted> · {money0(r.warrantyPartsCost)} en piezas</Muted>}
            </Row>
            <Row label="Quedaron sin arreglo">{r.unrepairable.toLocaleString('es-MX')}</Row>
            <Row label="No quisieron la reparación">{r.declined.toLocaleString('es-MX')}</Row>
            <Row label="No los recogieron (se quedaron)">
              {(r.abandoned ?? 0).toLocaleString('es-MX')}
            </Row>
            <Row label="Piezas de Partes en lo entregado">{money0(r.partsCost)}</Row>
            <Row label="Cobrado menos piezas">{money0(r.collected - r.partsCost)}</Row>
          </dl>
          <div className="grid grid-cols-2 gap-10 border-t border-border pt-5">
            <RankedBars
              title="Por técnico (entregados)"
              groups={r.byTechnician}
              countLabel="entregados"
              empty="No se entregó nada en este periodo."
            />
            <RankedBars
              title="Por tipo de aparato (cobrado)"
              groups={r.byDeviceType}
              countLabel="entregados"
              empty="No se cobró nada en este periodo."
            />
          </div>
        </Card>

        <Card title="Últimos 12 meses" subtitle="Lo cobrado en reparaciones cada mes">
          <MonthlyChart
            months={data.months}
            highlight={highlight}
            onPick={(month) => choosePeriod(pickPeriod('month', fromDayKey(month)))}
          />
        </Card>

        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl border border-border bg-card px-6 py-4 outline-none hover:bg-[#f9f9f9] focus-visible:ring-[3px] focus-visible:ring-ring/40">
            <span className="text-xl font-bold text-foreground">Mis productos y Partes</span>
            <span className="text-base text-muted-foreground">
              Vendido {money0(p.revenue)} · Ganancia {signedMoney0(p.profit)}
            </span>
            <ChevronDown
              className="ml-auto size-6 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="flex flex-col gap-6 pt-6">
            <Card title="Mis productos">
              {p.belowCost > 0 && (
                <Warning>
                  {plural(p.belowCost, 'venta fue', 'ventas fueron')} por menos de lo que costó el
                  producto.
                </Warning>
              )}
              <dl className="grid grid-cols-2 gap-x-10 gap-y-1">
                <Row label="Unidades vendidas">{p.unitsSold.toLocaleString('es-MX')}</Row>
                <Row label="Compraste productos por">{money0(p.invested)}</Row>
                <Row label="Vendido">{money0(p.revenue)}</Row>
                <Row label="Mandaste a partes">
                  {plural(p.sentToParts, 'unidad', 'unidades')}
                  {p.sentToParts > 0 && <Muted> · costaron {money0(p.sentToPartsCost)}</Muted>}
                </Row>
                <Row label="Lo que costaron (compra y refacciones)">{money0(p.costOfSold)}</Row>
                <Row label="Para vender hoy">
                  {plural(p.stockUnits, 'unidad', 'unidades')}
                  {p.stockUnits > 0 && <Muted> · costaron {money0(p.stockCost)}</Muted>}
                </Row>
                <Row
                  label="Ganancia en lo vendido"
                  valueClass={p.profit < 0 ? 'text-destructive' : ''}
                >
                  {signedMoney0(p.profit)}
                </Row>
                <Row label="Esperas sacar de lo que queda">
                  {money0(p.stockExpected)}
                  {p.stockWithoutPrice > 0 && (
                    <Muted> · {p.stockWithoutPrice} sin precio esperado</Muted>
                  )}
                </Row>
              </dl>
              {p.top.length > 0 && (
                <div className="border-t border-border pt-5">
                  <h3 className="mb-2 text-lg font-semibold text-foreground">
                    Los que más dejaron en el periodo
                  </h3>
                  <table className="w-full text-base">
                    <thead>
                      <tr className="text-sm text-muted-foreground">
                        <th className="py-1.5 text-left font-semibold">Producto</th>
                        <th className="py-1.5 text-right font-semibold">Vendidas</th>
                        <th className="py-1.5 text-right font-semibold">Vendido</th>
                        <th className="py-1.5 text-right font-semibold">Ganancia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.top.map((t) => (
                        <tr key={t.id} className="border-t border-border">
                          <td className="max-w-0 truncate py-2 pr-4" title={t.description}>
                            {t.description}
                          </td>
                          <td className="py-2 text-right tabular-nums">{t.units}</td>
                          <td className="py-2 text-right tabular-nums">{money0(t.revenue)}</td>
                          <td
                            className={cn(
                              'py-2 text-right font-semibold tabular-nums',
                              t.profit < 0 && 'text-destructive'
                            )}
                          >
                            {signedMoney0(t.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Partes">
              <dl className="grid grid-cols-2 gap-x-10 gap-y-1">
                <Row label="Piezas compradas">
                  {parts.boughtPieces.toLocaleString('es-MX')}
                  <Muted> · {money0(parts.boughtCost)}</Muted>
                  {parts.boughtWithoutPrice > 0 && (
                    <Muted>
                      {' '}
                      ({plural(parts.boughtWithoutPrice, 'compra', 'compras')} sin costo)
                    </Muted>
                  )}
                </Row>
                <Row label="Piezas usadas (“Usé…”)">
                  {parts.usedPieces.toLocaleString('es-MX')}
                  <Muted> · {money0(parts.usedCost)}</Muted>
                </Row>
                <Row label="Hay en el inventario hoy">
                  {plural(parts.stockPieces, 'pieza', 'piezas')}
                  <Muted> · {money0(parts.stockCost)}</Muted>
                </Row>
                <Row label="De las usadas, con equipo anotado">
                  {parts.usedLinkedPieces.toLocaleString('es-MX')}
                  {parts.usedPieces > 0 && (
                    <Muted> de {parts.usedPieces.toLocaleString('es-MX')}</Muted>
                  )}
                </Row>
              </dl>
            </Card>
          </div>
        </details>

        <details className="rounded-2xl border border-border bg-card px-6 py-4 text-base">
          <summary className="cursor-pointer font-semibold text-foreground">Cómo se cuenta</summary>
          <ul className="mt-3 list-disc space-y-1.5 pl-6 text-muted-foreground">
            <li>
              <b className="text-foreground">Cobrado</b> es el costo final de cada aparato el día
              que se entregó (lo que no tuvo arreglo, la revisión). Un anticipo cuenta el día que lo
              dejaron y se descuenta de lo que se cobra al entregar, para no contarlo dos veces.
            </li>
            <li>
              <b className="text-foreground">Lo que costó un producto</b> es su compra más las
              refacciones, repartidas entre las unidades del lote.
            </li>
            <li>
              <b className="text-foreground">Piezas</b>: solo cuentan las que se descontaron con
              “Usé…”. Para que cuenten en una reparación, escribe el ID del equipo al usarlas.
            </li>
            <li>
              <b className="text-foreground">Lo que compraste</b>: productos y partes por la fecha
              en que se dieron de alta en el programa. Las piezas que se usaron antes de esta
              versión no se pueden saber, así que esas compras pueden salir más chicas.
            </li>
            <li>
              <b className="text-foreground">No incluye</b> renta, sueldos, luz ni otros gastos: lo
              cobrado no es la ganancia final del negocio.
            </li>
            <li>
              <b className="text-foreground">En el taller</b> cuenta solo los aparatos que entraron
              en el periodo (por la fecha de la nota), igual que la barra de pendientes de Notas.
              Con “Todo” salen también las notas viejas que nunca se marcaron como entregadas.
            </li>
            <li>Las notas y productos en la Papelera no cuentan.</li>
          </ul>
        </details>
      </div>
    </div>
  )
}

/** "Pendientes de este mes": el título del tercer cuadro dice el periodo elegido */
function pendingTitle(p: Period): string {
  switch (p.kind) {
    case 'today':
      return 'Pendientes de hoy'
    case 'week':
      return 'Pendientes de esta semana'
    case 'month':
      return 'Pendientes de este mes'
    case 'lastMonth':
      return 'Pendientes del mes pasado'
    case 'year':
      return 'Pendientes de este año'
    case 'all':
      return 'Todos los pendientes'
    case 'picked': {
      const name = periodName(p)
      return `Pendientes de${p.unit === 'week' ? ' la' : p.unit === 'month' ? '' : 'l'} ${name.charAt(0).toLowerCase()}${name.slice(1)}`
    }
  }
}

function Tile({
  label,
  value,
  detail,
  hero,
  valueClass
}: Readonly<{
  label: string
  value: string
  detail?: ReactNode
  /** La cifra principal de la pantalla (una sola) */
  hero?: boolean
  valueClass?: string
}>): ReactElement {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card px-5 py-4">
      <span className="text-base font-semibold text-muted-foreground">{label}</span>
      <span
        className={cn(
          'font-bold tracking-tight text-foreground',
          hero ? 'text-5xl' : 'text-3xl',
          valueClass
        )}
      >
        {value}
      </span>
      {detail && <span className="text-base text-muted-foreground">{detail}</span>}
    </div>
  )
}

function Card({
  title,
  subtitle,
  children
}: Readonly<{ title: string; subtitle?: string; children: ReactNode }>): ReactElement {
  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-border bg-card px-6 py-5">
      <header>
        <h2 className="text-xl font-bold text-foreground">{title}</h2>
        {subtitle && <p className="text-base text-muted-foreground">{subtitle}</p>}
      </header>
      {children}
    </section>
  )
}

function Row({
  label,
  children,
  valueClass
}: Readonly<{ label: string; children: ReactNode; valueClass?: string }>): ReactElement {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-dashed border-border py-2">
      <dt className="text-base text-muted-foreground">{label}</dt>
      <dd className={cn('text-right text-lg font-semibold text-foreground', valueClass)}>
        {children}
      </dd>
    </div>
  )
}

function Muted({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  return <span className="text-base font-normal text-muted-foreground">{children}</span>
}

function Warning({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  return <InfoBar tone="warning">{children}</InfoBar>
}

function Notice({
  icon,
  title,
  action
}: Readonly<{ icon: ReactNode; title: string; action: ReactNode }>): ReactElement {
  return (
    <div className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-card px-6 py-8">
      <p className="flex items-center gap-3 text-xl font-semibold text-foreground">
        {icon}
        {title}
      </p>
      {action}
    </div>
  )
}
