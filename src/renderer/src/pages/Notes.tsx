import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { BellRing, History, Loader2, MessageCircleWarning, Plus, Search, X } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FailedNoticesDialog } from '@/components/notes/FailedNoticesDialog'
import { NotesTable } from '@/components/notes/NotesTable'
import { RemindersDialog } from '@/components/notes/RemindersDialog'
import { TableScroll } from '@/components/common/TableScroll'
import { useNotePages } from '@/lib/use-note-pages'
import { rememberPlace, useCameBack, useListPlace } from '@/lib/list-place'
import { useOpenOnly } from '@/lib/use-open-only'
import { StatusTabs, type TabOption } from '@/components/common/StatusTabs'
import { useLiveRefresh } from '@/lib/system'
import { api } from '@/lib/api'
import { daysLabel, OLD_IN_SHOP_DAYS } from '@/lib/notes'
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
type Counts = Record<
  'pending' | 'completed' | 'delivered' | 'cancelled' | 'old' | 'total',
  number
> & {
  /** A cuántas les toca recordatorio, y desde cuántos días */
  remind?: number
  remindDays?: number
  /** Avisos de WhatsApp que no le llegaron al cliente */
  failedNotices?: number
}

const LIST = '/notes'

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
  const [search, setSearch] = useState(place.search)
  const [query, setQuery] = useState(place.search.trim())
  const [counts, setCounts] = useState<Counts | null>(null)
  const [showReminders, setShowReminders] = useState(false)
  const [showFailed, setShowFailed] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  // El buscador espera a que se deje de escribir
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])
  useEffect(() => rememberPlace(LIST, { search }), [search])
  useEffect(() => sessionStorage.setItem(TAB_KEY, tab), [tab])
  // Al regresar, lo buscado queda marcado: al teclear otra cosa se reemplaza
  useEffect(() => searchRef.current?.select(), [])

  const filter = useMemo(() => {
    const p = new URLSearchParams()
    // Al buscar se busca en todas, para no "perder" una nota por estar en otra pestaña
    if (query) p.set('q', query)
    else {
      if (tab === 'old') p.set('age', 'old')
      else if (tab !== 'all') p.set('status', tab)
      // En taller y Listos, sin lo de más de 90 días (eso está en su pestaña)
      if (tab === 'pending' || tab === 'completed') p.set('age', 'recent')
    }
    return p.toString()
  }, [tab, query])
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

  const loadCounts = useCallback((): void => {
    api<Counts>('/service-notes/counts')
      .then(setCounts)
      .catch(() => undefined)
  }, [])
  useEffect(() => {
    const t = setTimeout(loadCounts, 0)
    return () => clearTimeout(t)
  }, [loadCounts, filter])
  // Las recargas en vivo no ponen "Cargando…" ni pierden lo ya cargado
  useLiveRefresh(['ServiceNote', 'NoteItem', 'Client', 'WhatsAppMessage'], () => {
    refresh()
    loadCounts()
  })

  return (
    <div className={pageClass('list')}>
      {/* Buscador */}
      <div className="relative">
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
          onChange={setTab}
          label="Estado de las notas"
          counts={counts && { ...counts, all: counts.total }}
        />
      )}

      {!query && !!counts?.failedNotices && (
        <InfoBar
          tone="error"
          live={false}
          icon={<MessageCircleWarning />}
          title={
            counts.failedNotices === 1
              ? '1 aviso no salió'
              : `${counts.failedNotices} avisos no salieron`
          }
          action={
            <Button variant="outline" onClick={() => setShowFailed(true)}>
              {counts.failedNotices === 1 ? 'Ver cuál' : 'Ver cuáles'}
            </Button>
          }
        >
          {counts.failedNotices === 1
            ? 'A ese cliente no le llegó el WhatsApp.'
            : 'A esos clientes no les llegó el WhatsApp.'}
        </InfoBar>
      )}
      {showFailed && (
        <FailedNoticesDialog
          onClose={() => {
            setShowFailed(false)
            loadCounts()
          }}
        />
      )}

      {!query && !!counts?.remind && (
        <InfoBar
          live={false}
          icon={<BellRing />}
          title={
            counts.remind === 1
              ? '1 cliente no ha pasado por su equipo'
              : `${counts.remind} clientes no han pasado por su equipo`
          }
          action={
            <Button variant="outline" onClick={() => setShowReminders(true)}>
              Ver y mandar recordatorio
            </Button>
          }
        >
          Listo desde hace {daysLabel(counts.remindDays ?? 7).toLowerCase()} o más.
        </InfoBar>
      )}
      {showReminders && (
        <RemindersDialog
          onClose={() => {
            setShowReminders(false)
            loadCounts()
          }}
        />
      )}

      {tab === 'old' && !query && (
        <InfoBar live={false} icon={<History />}>
          Equipos sin entregar que llegaron hace más de {OLD_IN_SHOP_DAYS} días. Muchos ya se
          entregaron sin marcarlos, no tienen arreglo o los dejaron: ábrelos y márcalos como
          corresponda.
        </InfoBar>
      )}

      {error && <LoadError error={error} onRetry={retry} />}

      {/* Renglones: la tabla ocupa lo que queda y hace scroll; trae más sola al bajar */}
      {loading && notes.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando notas…
        </p>
      ) : notes.length === 0 ? (
        !error && <EmptyState tab={tab} query={query} />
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
          <NotesTable notes={notes} label="Notas" />
        </TableScroll>
      )}
    </div>
  )
}

function EmptyState({ tab, query }: Readonly<{ tab: Tab; query: string }>): ReactElement {
  const EMPTY: Record<Tab, string> = {
    pending: 'No hay aparatos en el taller.',
    completed: 'No hay aparatos esperando a que los recojan.',
    delivered: 'Todavía no hay entregas.',
    old: `No hay equipos de más de ${OLD_IN_SHOP_DAYS} días sin entregar.`,
    all: 'Todavía no hay notas.'
  }
  const text = query ? `No hay notas que coincidan con “${query}”.` : EMPTY[tab]
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
      <p className="text-lg text-muted-foreground">{text}</p>
      {!query && (
        <Button size="lg" asChild>
          <Link to="/notes/new">
            <Plus aria-hidden /> Nueva nota
          </Link>
        </Button>
      )}
    </div>
  )
}
