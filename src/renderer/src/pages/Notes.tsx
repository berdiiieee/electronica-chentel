import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { History, Loader2, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NotesTable } from '@/components/notes/NotesTable'
import { cn } from '@/lib/utils'
import { useLiveRefresh } from '@/lib/system'
import { api } from '@/lib/api'
import { OLD_IN_SHOP_DAYS } from '@/lib/notes'
import type { NotePage, ServiceNote } from '@/types'

type Tab = 'pending' | 'completed' | 'delivered' | 'old' | 'all'

/** Cada pestaña con el color de su estado (el mismo de la franja y la etiqueta). */
const TABS: { value: Tab; label: string; tone: string; active: string; count: string }[] = [
  {
    value: 'all',
    label: 'Todas',
    tone: 'border-border',
    active: 'border-foreground bg-secondary',
    count: 'bg-foreground text-background'
  },
  {
    value: 'pending',
    label: 'En taller',
    tone: 'border-amber-300',
    active: 'border-amber-500 bg-amber-50',
    count: 'bg-amber-500 text-white'
  },
  {
    value: 'completed',
    label: 'Listos para entregar',
    tone: 'border-blue-300',
    active: 'border-blue-600 bg-blue-50',
    count: 'bg-blue-600 text-white'
  },
  {
    value: 'delivered',
    label: 'Entregados',
    tone: 'border-emerald-300',
    active: 'border-emerald-600 bg-emerald-50',
    count: 'bg-emerald-600 text-white'
  },
  {
    // Sin entregar y de hace más de 90 días: no cuentan en "En taller" ni en "Listos"
    value: 'old',
    label: `+${OLD_IN_SHOP_DAYS} días`,
    tone: 'border-rose-300',
    active: 'border-rose-600 bg-rose-50',
    count: 'bg-rose-600 text-white'
  }
]

const PAGE = 50
// La pestaña se recuerda mientras el programa está abierto; al abrirlo empieza en "Todas"
const TAB_KEY = 'chentel-notes-tab'

function savedTab(): Tab {
  const v = sessionStorage.getItem(TAB_KEY)
  return TABS.some((t) => t.value === v) ? (v as Tab) : 'all'
}

/** Cursor de la última nota de la lista (mismo formato que el del servidor). */
function cursorOf(notes: ServiceNote[]): string | null {
  const last = notes[notes.length - 1]
  return last ? `${new Date(last.date).getTime()}_${last.id}` : null
}

/** pending y completed sin lo de más de 90 días (eso va en old) */
type Counts = Record<'pending' | 'completed' | 'delivered' | 'cancelled' | 'old' | 'total', number>

export default function Notes(): ReactElement {
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>(savedTab)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [notes, setNotes] = useState<ServiceNote[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [counts, setCounts] = useState<Counts | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  // Hasta qué nota se cargó, para que una recarga en vivo no pierda "Cargar más"
  const lastLoadedRef = useRef<string | null>(null)
  const requestId = useRef(0)

  // El buscador espera a que se deje de escribir
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const params = useCallback(
    (limit: number, cursor?: string, through?: string): string => {
      const p = new URLSearchParams()
      // Al buscar se busca en todas, para no "perder" una nota por estar en otra pestaña
      if (!query) {
        if (tab === 'old') p.set('age', 'old')
        else if (tab !== 'all') p.set('status', tab)
        // En taller y Listos, sin lo de más de 90 días (eso está en su pestaña)
        if (tab === 'pending' || tab === 'completed') p.set('age', 'recent')
      }
      if (query) p.set('q', query)
      p.set('limit', String(limit))
      if (cursor) p.set('cursor', cursor)
      if (through) p.set('through', through)
      return p.toString()
    },
    [tab, query]
  )

  const load = useCallback(
    (silent: boolean): void => {
      const id = ++requestId.current
      if (!silent) {
        setLoading(true)
        lastLoadedRef.current = null
      }
      setError('')
      const through = silent ? (lastLoadedRef.current ?? undefined) : undefined
      Promise.all([
        api<NotePage>(`/service-notes?${params(PAGE, undefined, through)}`),
        api<Counts>('/service-notes/counts')
      ])
        .then(([page, c]) => {
          if (id !== requestId.current) return
          setNotes(page.notes)
          setNextCursor(page.nextCursor)
          setCounts(c)
          lastLoadedRef.current = cursorOf(page.notes)
        })
        .catch((err) => {
          if (id !== requestId.current) return
          setError(err instanceof Error ? err.message : 'No se pudieron cargar las notas')
        })
        .finally(() => {
          if (id === requestId.current) setLoading(false)
        })
    },
    [params]
  )

  useEffect(() => {
    const t = setTimeout(() => load(false), 0)
    return () => clearTimeout(t)
  }, [load])
  // Las recargas en vivo no ponen "Cargando…" ni pierden lo ya cargado
  useLiveRefresh(['ServiceNote', 'NoteItem', 'Client'], () => load(true))

  async function loadMore(): Promise<void> {
    if (!nextCursor) return
    setLoadingMore(true)
    try {
      const page = await api<NotePage>(`/service-notes?${params(PAGE, nextCursor)}`)
      setNotes((prev) => {
        const seen = new Set(prev.map((n) => n.id))
        return [...prev, ...page.notes.filter((n) => !seen.has(n.id))]
      })
      if (page.notes.length > 0) lastLoadedRef.current = cursorOf(page.notes)
      setNextCursor(page.nextCursor)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar más notas')
    } finally {
      setLoadingMore(false)
    }
  }

  function chooseTab(next: Tab): void {
    setTab(next)
    sessionStorage.setItem(TAB_KEY, next)
  }

  return (
    <div className="flex w-full flex-col gap-4 px-6 pt-5 pb-10">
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
            className="cursor-pointer font-semibold text-primary hover:underline"
            onClick={() => setSearch('')}
          >
            Quitar búsqueda
          </button>
        </p>
      ) : (
        <div role="tablist" aria-label="Estado de las notas" className="grid grid-cols-5 gap-3">
          {TABS.map((t) => {
            const active = tab === t.value
            const n = counts && (t.value === 'all' ? counts.total : counts[t.value])
            return (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => chooseTab(t.value)}
                title={
                  t.value === 'old'
                    ? `Sin entregar y recibidos hace más de ${OLD_IN_SHOP_DAYS} días`
                    : undefined
                }
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left text-lg font-semibold transition-colors',
                  active
                    ? cn(t.active, 'font-bold text-foreground')
                    : cn(
                        t.tone,
                        'bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
                      )
                )}
              >
                {t.label}
                {n != null && (
                  <span
                    className={cn(
                      'min-w-10 rounded-full px-2.5 py-0.5 text-center text-base font-bold',
                      t.count
                    )}
                  >
                    {n}
                  </span>
                )}
              </button>
            )
          })}
        </div>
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

      {/* Renglones */}
      {loading && notes.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando notas…
        </p>
      ) : notes.length === 0 ? (
        <EmptyState tab={tab} query={query} />
      ) : (
        <NotesTable notes={notes} label="Notas" />
      )}

      {nextCursor && (
        <Button
          variant="outline"
          size="lg"
          className="self-center"
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? 'Cargando…' : `Cargar ${PAGE} más`}
        </Button>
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
