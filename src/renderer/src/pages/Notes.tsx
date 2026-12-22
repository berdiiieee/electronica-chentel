import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NoteRow } from '@/components/notes/NoteRow'
import { useLiveRefresh } from '@/lib/system'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { NotePage, ServiceNote } from '@/types'

type Tab = 'pending' | 'completed' | 'delivered' | 'all'

const TABS: { value: Tab; label: string }[] = [
  { value: 'pending', label: 'En taller' },
  { value: 'completed', label: 'Listos para entregar' },
  { value: 'delivered', label: 'Entregados' },
  { value: 'all', label: 'Todas' }
]

const PAGE = 50
const TAB_KEY = 'chentel-notes-tab'

function savedTab(): Tab {
  const v = localStorage.getItem(TAB_KEY)
  return TABS.some((t) => t.value === v) ? (v as Tab) : 'pending'
}

/** Cursor de la última nota de la lista (mismo formato que el del servidor). */
function cursorOf(notes: ServiceNote[]): string | null {
  const last = notes[notes.length - 1]
  return last ? `${new Date(last.date).getTime()}_${last.id}` : null
}

type Counts = Record<'pending' | 'completed' | 'delivered' | 'cancelled' | 'total', number>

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
      if (tab !== 'all' && !query) p.set('status', tab)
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
    localStorage.setItem(TAB_KEY, next)
  }

  const tabCount = (t: Tab): number | null =>
    counts ? (t === 'all' ? counts.total : counts[t]) : null

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-8 pt-6 pb-10">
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
        <div
          role="tablist"
          aria-label="Estado de las notas"
          className="flex gap-2 border-b border-border"
        >
          {TABS.map((t) => {
            const active = tab === t.value
            const n = tabCount(t.value)
            return (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => chooseTab(t.value)}
                className={cn(
                  '-mb-px flex cursor-pointer items-center gap-2 border-b-[3px] px-4 py-3 text-lg font-semibold transition-colors',
                  active
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                )}
              >
                {t.label}
                {n !== null && (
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
        <ul className="flex flex-col gap-2" aria-label="Notas">
          {notes.map((n) => (
            <li key={n.id}>
              <NoteRow note={n} />
            </li>
          ))}
        </ul>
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
