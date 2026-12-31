import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Loader2, Plus, Search, X } from 'lucide-react'
import { DateButton, PeriodFilterLine } from '@/components/common/PeriodPicker'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BulkClose } from '@/components/notes/BulkClose'
import { NotesTable } from '@/components/notes/NotesTable'
import { useDeliver } from '@/components/notes/use-deliver'
import { PendingBar } from '@/components/pending/PendingBar'
import { TableScroll } from '@/components/common/TableScroll'
import { useNotePages } from '@/lib/use-note-pages'
import { rememberPlace, useCameBack, useListPlace } from '@/lib/list-place'
import { usePending, type PendingKind } from '@/lib/pending'
import { periodName, periodRange, rangeParams, SHORT_PRESETS, type Period } from '@/lib/period'
import { useToday } from '@/lib/use-today'
import { useOpenOnly } from '@/lib/use-open-only'
import { StatusTabs, type TabOption } from '@/components/common/StatusTabs'
import { useLiveRefresh } from '@/lib/system'
import { api } from '@/lib/api'
import { OLD_IN_SHOP_DAYS } from '@/lib/notes'
import { pageClass } from '@/components/layout/page-layout'

type Tab = 'pending' | 'completed' | 'delivered' | 'old' | 'all'

/** Cada pestaña con el color de su estado (el mismo de la franja y la etiqueta). */
const TABS: TabOption<Tab>[] = [
  { value: 'all', label: 'Todas', tone: 'neutral' },
  { value: 'pending', label: 'En taller', tone: 'amber' },
  { value: 'completed', label: 'Listos para entregar', short: 'Listos', tone: 'blue' },
  { value: 'delivered', label: 'Entregados', tone: 'emerald' },
  // Sin entregar y de hace más de 90 días: no cuentan en "En taller" ni en "Listos"
  {
    value: 'old',
    label: `+${OLD_IN_SHOP_DAYS} días`,
    tone: 'rose',
    title: `Sin entregar y recibidos hace más de ${OLD_IN_SHOP_DAYS} días`
  }
]

// La pestaña se recuerda mientras el programa está abierto; al abrirlo empieza en "Todas"
const TAB_KEY = 'chentel-notes-tab'

function savedTab(wanted?: string): Tab {
  // Desde otra pantalla se puede pedir una pestaña ("+90 días" en Estadísticas)
  const v = wanted ?? sessionStorage.getItem(TAB_KEY)
  return TABS.some((t) => t.value === v) ? (v as Tab) : 'all'
}

/** pending y completed sin lo de más de 90 días (eso va en old) */
type Counts = Record<'pending' | 'completed' | 'delivered' | 'cancelled' | 'old' | 'total', number>

const LIST = '/notes'
const NONE: ReadonlySet<string> = new Set()

/** "Notas" en el menú empieza limpio, también si ya se está aquí */
export default function Notes(): ReactElement {
  return <NotesList key={useLocation().key} />
}

function NotesList(): ReactElement {
  const navigate = useNavigate()
  const back = useCameBack()
  const wantedTab = (useLocation().state as { tab?: string } | null)?.tab
  const [tab, setTab] = useState<Tab>(() => savedTab(back ? undefined : wantedTab))
  const place = useListPlace(LIST)
  const pendingPeriod = usePending().period
  const today = useToday()
  // Una fecha elegida aquí, o un dato de la barra de pendientes (con el periodo de la barra)
  const [period, setPeriod] = useState<Period | null>(place.period)
  const [kind, setKind] = useState<PendingKind | null>(place.pending)
  const [search, setSearch] = useState(place.search)
  const [query, setQuery] = useState(place.search.trim())
  const [counts, setCounts] = useState<Counts | null>(null)
  /** Pestaña "+90 días": las marcadas para ponerlas al corriente juntas */
  const [marks, setMarks] = useState<ReadonlySet<string>>(NONE)
  const searchRef = useRef<HTMLInputElement>(null)

  // El buscador espera a que se deje de escribir
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])
  useEffect(() => rememberPlace(LIST, { search, period, pending: kind }), [search, period, kind])
  useEffect(() => sessionStorage.setItem(TAB_KEY, tab), [tab])
  // Al regresar, lo buscado queda marcado: al teclear otra cosa se reemplaza
  useEffect(() => searchRef.current?.select(), [])

  /** La fecha y los pendientes: también cuentan en el número de cada pestaña */
  const narrow = useMemo(() => {
    const range = kind ? pendingPeriod : period
    const p = new URLSearchParams(range ? rangeParams(periodRange(range)) : {})
    if (kind) p.set('pending', kind)
    return p.toString()
    // `today`: a medianoche "Hoy" ya es otro día
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, kind, pendingPeriod, today])
  const filter = useMemo(() => {
    const p = new URLSearchParams(query ? '' : narrow)
    // Al buscar se busca en todas (también en todas las fechas), para no "perder" una nota
    if (query) p.set('q', query)
    else {
      if (tab === 'old') p.set('age', 'old')
      else if (tab !== 'all') p.set('status', tab)
      // En taller y Listos, sin lo de más de 90 días (eso está en su pestaña)
      if (tab === 'pending' || tab === 'completed') p.set('age', 'recent')
    }
    return p.toString()
  }, [tab, query, narrow])
  const { notes, ready, loading, loadingMore, hasMore, error, through, loadMore, refresh, retry } =
    useNotePages(filter, place)
  useEffect(() => {
    if (ready) rememberPlace(LIST, { through })
  }, [ready, through])
  const upToDate = ready && query === search.trim()
  const openOnly = useOpenOnly(
    search,
    upToDate,
    notes.length === 1 ? () => navigate(`/notes/${notes[0].id}`) : undefined
  )

  const countsId = useRef(0)
  const loadCounts = useCallback((): void => {
    const id = ++countsId.current
    api<Counts>(`/service-notes/counts?${narrow}`)
      .then((c) => {
        if (id === countsId.current) setCounts(c)
      })
      .catch(() => undefined)
  }, [narrow])
  useEffect(() => {
    const t = setTimeout(loadCounts, 0)
    return () => clearTimeout(t)
  }, [loadCounts, filter])
  // Las recargas en vivo no ponen "Cargando…" ni pierden lo ya cargado
  useLiveRefresh(['ServiceNote', 'NoteItem', 'Client', 'WhatsAppMessage'], () => {
    refresh()
    loadCounts()
  })

  const { deliverDialog, openDeliverById } = useDeliver(() => {
    refresh()
    loadCounts()
  })

  const clearFilter = (): void => {
    setPeriod(null)
    setKind(null)
  }
  /** Un dato de la barra de pendientes: justo esas notas, estén en la pestaña que estén */
  const showPending = (next: PendingKind | null): void => {
    setTab('all')
    setPeriod(null)
    setKind(next)
  }

  return (
    <div className={pageClass('list', 'gap-4')}>
      {deliverDialog}
      {/* Buscador y fecha */}
      <div className="flex items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            ref={searchRef}
            autoFocus
            aria-label="Buscar notas"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) openOnly()
              if (e.key === 'Escape') setSearch('')
            }}
            placeholder="Buscar por nombre, teléfono, ID (1012 o 1012-B) o aparato"
            className="h-14 pr-12 pl-13 text-lg"
          />
          {search && (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              onClick={() => {
                setSearch('')
                searchRef.current?.focus()
              }}
              className="absolute top-1/2 right-3 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </div>
        <DateButton
          value={period}
          onChange={(p) => {
            setSearch('')
            setKind(null)
            setPeriod(p)
          }}
          presets={SHORT_PRESETS}
          active={!!period && !query}
          label={period ? `Fecha de las notas: ${periodName(period)}` : 'Fecha de las notas'}
          className="h-14"
        >
          Fecha
        </DateButton>
      </div>

      {!query && <PendingBar shown={kind} onShow={showPending} />}

      {/* Pestañas */}
      {query ? (
        <p className="text-base text-muted-foreground">
          Buscando “{query}” en todas las notas.{' '}
          <button
            type="button"
            className="cursor-pointer font-semibold text-foreground underline underline-offset-4 hover:text-primary-hover"
            onClick={() => setSearch('')}
          >
            Quitar búsqueda
          </button>
        </p>
      ) : (
        <StatusTabs
          tabs={TABS}
          value={tab}
          onChange={(t) => {
            setTab(t)
            setMarks(NONE)
          }}
          label="Estado de las notas"
          counts={counts && { ...counts, all: counts.total }}
        />
      )}

      {!query && period && (
        <PeriodFilterLine
          value={period}
          onChange={setPeriod}
          onClear={() => setPeriod(null)}
          what={tab === 'delivered' ? 'Entregadas:' : 'Recibidas:'}
        />
      )}

      {tab === 'old' && !query && notes.length > 0 && (
        <BulkClose
          marked={ready ? notes.filter((n) => marks.has(n.id)) : []}
          onDone={() => setMarks(NONE)}
        />
      )}

      {error && <LoadError error={error} onRetry={retry} />}

      {/* Renglones: la tabla ocupa lo que queda y hace scroll; trae más sola al bajar */}
      {loading && notes.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando notas…
        </p>
      ) : notes.length === 0 ? (
        !error && (
          <EmptyState tab={tab} query={query} onClear={period || kind ? clearFilter : undefined} />
        )
      ) : (
        <TableScroll
          key={filter}
          list={LIST}
          view={filter}
          rows={notes.length}
          busy={!upToDate}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onEndReached={loadMore}
        >
          <NotesTable
            notes={notes}
            label="Notas"
            // En "Listos", y al buscar: el cliente llega, se busca su nombre y se le entrega
            onDeliver={tab === 'completed' || query ? (n) => void openDeliverById(n.id) : undefined}
            marks={tab === 'old' && !query ? { ids: marks, onChange: setMarks } : undefined}
          />
        </TableScroll>
      )}
    </div>
  )
}

function EmptyState({
  tab,
  query,
  onClear
}: Readonly<{
  tab: Tab
  query: string
  /** Hay una fecha (o un pendiente) puesta: se ofrece quitarla en lugar de "Nueva nota" */
  onClear?: () => void
}>): ReactElement {
  const EMPTY: Record<Tab, string> = {
    pending: 'No hay aparatos en el taller.',
    completed: 'No hay aparatos esperando a que los recojan.',
    delivered: 'Todavía no hay entregas.',
    old: `No hay equipos de más de ${OLD_IN_SHOP_DAYS} días sin entregar.`,
    all: 'Todavía no hay notas.'
  }
  const text = query
    ? `No hay notas que coincidan con “${query}”.`
    : onClear
      ? tab === 'delivered'
        ? 'No se entregó nada en esa fecha.'
        : 'No hay notas así en este periodo.'
      : EMPTY[tab]
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
      <p className="text-lg text-muted-foreground">{text}</p>
      {!query && onClear && (
        <Button variant="outline" onClick={onClear}>
          Ver todas las notas
        </Button>
      )}
      {!query && !onClear && (
        <Button size="lg" asChild>
          <Link to="/notes/new">
            <Plus aria-hidden /> Nueva nota
          </Link>
        </Button>
      )}
    </div>
  )
}
