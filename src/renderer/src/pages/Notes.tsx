import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BellRing, History, Loader2, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NotesTable } from '@/components/notes/NotesTable'
import { RemindersDialog } from '@/components/notes/RemindersDialog'
import { TableScroll } from '@/components/common/TableScroll'
import { useNotePages } from '@/lib/use-note-pages'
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
  { value: 'completed', label: 'Listos para entregar', tone: 'blue' },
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

function savedTab(): Tab {
  const v = sessionStorage.getItem(TAB_KEY)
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
}

export default function Notes(): ReactElement {
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>(savedTab)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [counts, setCounts] = useState<Counts | null>(null)
  const [showReminders, setShowReminders] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  // El buscador espera a que se deje de escribir
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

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
  const { notes, loading, loadingMore, hasMore, error, loadMore, refresh } = useNotePages(filter)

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
  useLiveRefresh(['ServiceNote', 'NoteItem', 'Client'], () => {
    refresh()
    loadCounts()
  })

  function chooseTab(next: Tab): void {
    setTab(next)
    sessionStorage.setItem(TAB_KEY, next)
  }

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
            if (e.key === 'Enter' && notes.length === 1 && query === search.trim())
              navigate(`/notes/${notes[0].id}`)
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
          onChange={chooseTab}
          label="Estado de las notas"
          counts={counts && { ...counts, all: counts.total }}
        />
      )}

      {!query && !!counts?.remind && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-blue-300 bg-blue-50 px-4 py-2.5 text-base text-blue-900">
          <BellRing className="size-5 shrink-0" aria-hidden />
          <span className="flex-1">
            {counts.remind === 1
              ? '1 cliente no ha pasado por su equipo'
              : `${counts.remind} clientes no han pasado por su equipo`}{' '}
            (listo desde hace {daysLabel(counts.remindDays ?? 7).toLowerCase()} o más).
          </span>
          <Button variant="outline" onClick={() => setShowReminders(true)}>
            Ver y mandar recordatorio
          </Button>
        </div>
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
        <p className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-base text-rose-900">
          <History className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            Equipos sin entregar que llegaron hace más de {OLD_IN_SHOP_DAYS} días. Muchos ya se
            entregaron sin marcarlos, no tienen arreglo o los dejaron: ábrelos y márcalos como
            corresponda.
          </span>
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
        >
          {error}
        </p>
      )}

      {/* Renglones: la tabla ocupa lo que queda y hace scroll; trae más sola al bajar */}
      {loading && notes.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando notas…
        </p>
      ) : notes.length === 0 ? (
        <EmptyState tab={tab} query={query} />
      ) : (
        <TableScroll
          key={filter}
          rows={notes.length}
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
