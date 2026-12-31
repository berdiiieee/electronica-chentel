import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import type { NotePage, ServiceNote } from '@/types'

const PAGE = 50

/** Cursor de la última nota (mismo formato que el del servidor). */
function cursorOf(notes: ServiceNote[]): string | null {
  const last = notes[notes.length - 1]
  return last ? `${new Date(last.date).getTime()}_${last.id}` : null
}

const errorText = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback

/**
 * Notas de 50 en 50 para una tabla con scroll: `loadMore` trae las siguientes al
 * llegar al final y `refresh` (cambios en vivo) vuelve a traer todo lo ya cargado.
 *
 * Las dos van en fila: antes, si llegaba un cambio mientras se cargaban más, la
 * recarga terminaba después y regresaba la lista a las primeras 50 ("Cargar más"
 * parecía no hacer nada).
 *
 * `filter` son los parámetros de /service-notes sin limit ni cursor; si cambia,
 * se empieza de nuevo.
 */
export function useNotePages(
  filter: string | null,
  /** Al regresar a la lista: qué filtro tenía y hasta qué nota ya se había bajado */
  resume?: { view: string; through: string | null }
): {
  notes: ServiceNote[]
  /** Las notas ya son las de `filter` (al cambiarlo se quedan las de antes mientras llegan) */
  ready: boolean
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  error: string
  /** La última nota cargada, para seguir desde ahí al regresar */
  through: string | null
  loadMore: () => void
  refresh: () => void
  /** Vuelve a pedir lo que falló (la primera página o las siguientes) */
  retry: () => void
} {
  const [notes, setNotes] = useState<ServiceNote[]>([])
  /** De qué filtro son las notas que hay */
  const [loadedFilter, setLoadedFilter] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  /** Sube para volver a pedir la primera página cuando falló */
  const [attempt, setAttempt] = useState(0)
  /** Cambia con cada filtro nuevo: lo que llegue de antes se ignora */
  const gen = useRef(0)
  const loaded = useRef(false)
  const failed = useRef(false)
  const next = useRef<string | null>(null)
  const last = useRef<string | null>(null)
  const busyMore = useRef(false)
  /** Solo para la primera carga: al cambiar de pestaña se empieza con las primeras 50 */
  const resumeAt = useRef(resume)
  const queue = useRef<Promise<void>>(Promise.resolve())

  const url = useCallback(
    (extra: Record<string, string> = {}): string => {
      const p = new URLSearchParams(filter ?? '')
      p.set('limit', String(PAGE))
      for (const [k, v] of Object.entries(extra)) p.set(k, v)
      return `/service-notes?${p.toString()}`
    },
    [filter]
  )

  const apply = useCallback((page: NotePage, append: boolean): void => {
    setNotes((prev) => {
      if (!append) return page.notes
      const seen = new Set(prev.map((n) => n.id))
      return [...prev, ...page.notes.filter((n) => !seen.has(n.id))]
    })
    next.current = page.nextCursor
    setHasMore(!!page.nextCursor)
    if (page.notes.length > 0 || !append) last.current = cursorOf(page.notes) ?? last.current
  }, [])

  /** Una tarea a la vez (recargas y "más"), en el orden en que se pidieron */
  const serial = useCallback((task: () => Promise<void>): void => {
    queue.current = queue.current.then(task).catch(() => undefined)
  }, [])

  /**
   * Todo hasta `target` (aunque hayan llegado notas nuevas arriba), o la primera página si no se
   * dice. El servidor da hasta 1,000 por vez: se sigue pidiendo para no recortar la lista.
   */
  const fetchThrough = useCallback(
    async (target: string | null, current: () => boolean): Promise<NotePage> => {
      const extra: Record<string, string> = target ? { through: target } : {}
      let page = await api<NotePage>(url(extra))
      const all = { ...page }
      while (
        target &&
        page.nextCursor &&
        page.notes.length > 0 &&
        cursorOf(page.notes) !== target
      ) {
        if (!current()) break
        page = await api<NotePage>(url({ ...extra, cursor: page.nextCursor }))
        if (page.notes.length === 0) break
        all.notes = [...all.notes, ...page.notes]
        all.nextCursor = page.nextCursor
      }
      return all
    },
    [url]
  )

  // Primera página: cada vez que cambia el filtro
  useEffect(() => {
    if (filter === null) return
    const g = ++gen.current
    loaded.current = false
    failed.current = false
    next.current = null
    last.current = null
    const t = setTimeout(() => {
      setLoading(true)
      setError('')
      const at = resumeAt.current
      if (at?.view !== filter) resumeAt.current = undefined
      fetchThrough(at?.view === filter ? at.through : null, () => g === gen.current)
        .then((page) => {
          if (g !== gen.current) return
          apply(page, false)
          setLoadedFilter(filter)
          loaded.current = true
          resumeAt.current = undefined
        })
        .catch((err) => {
          if (g !== gen.current) return
          failed.current = true
          setNotes([])
          setLoadedFilter(filter)
          setHasMore(false)
          setError(errorText(err, 'No se pudieron cargar las notas'))
        })
        .finally(() => {
          if (g === gen.current) setLoading(false)
        })
    }, 0)
    return () => clearTimeout(t)
  }, [filter, fetchThrough, apply, attempt])

  const refresh = useCallback((): void => {
    // La primera página falló: con el cambio (o al volver la conexión) se pide otra vez
    if (failed.current) {
      setAttempt((n) => n + 1)
      return
    }
    const g = gen.current
    serial(async () => {
      if (g !== gen.current || !loaded.current) return
      try {
        const all = await fetchThrough(last.current, () => g === gen.current)
        if (g === gen.current) apply(all, false)
      } catch {
        // La siguiente recarga lo vuelve a intentar
      }
    })
  }, [serial, fetchThrough, apply])

  const loadMore = useCallback((): void => {
    if (busyMore.current || !next.current) return
    const g = gen.current
    busyMore.current = true
    setLoadingMore(true)
    serial(async () => {
      try {
        const cursor = next.current
        if (g !== gen.current || !cursor) return
        const page = await api<NotePage>(url({ cursor }))
        if (g === gen.current) apply(page, true)
      } catch (err) {
        if (g === gen.current) setError(errorText(err, 'No se pudieron cargar más notas'))
      } finally {
        busyMore.current = false
        setLoadingMore(false)
      }
    })
  }, [serial, url, apply])

  const retry = useCallback((): void => {
    setError('')
    if (loaded.current) loadMore()
    else setAttempt((n) => n + 1)
  }, [loadMore])

  return {
    notes,
    ready: loadedFilter === filter,
    loading,
    loadingMore,
    hasMore,
    error,
    through: cursorOf(notes),
    loadMore,
    refresh,
    retry
  }
}
