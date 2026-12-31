import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { dismissToast, toast } from '@/hooks/use-toast'
import { useLocation } from 'react-router-dom'
import { api } from '@/lib/api'
import {
  firstTimeToday,
  PendingContext,
  pendingHeadline,
  pendingParts,
  savedPendingPeriod,
  savePendingPeriod,
  type Pending,
  type PendingState
} from '@/lib/pending'
import { periodRange, rangeParams, type Period } from '@/lib/period'
import { useLiveRefresh } from '@/lib/system'
import { useToday } from '@/lib/use-today'

/** Cada cuánto se vuelve a revisar aunque nada cambie (los días pasan solos) */
const RECHECK_MS = 15 * 60 * 1000

/** Los pendientes y recordatorios, una sola vez para la campana del menú y la barra de Notas. */
export function PendingProvider({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  const [period, choose] = useState<Period>(savedPendingPeriod)
  const [data, setData] = useState<PendingState['data']>(null)
  const requestId = useRef(0)
  const today = useToday()

  const reload = useCallback((): void => {
    const id = ++requestId.current
    const q = new URLSearchParams(rangeParams(periodRange(period)))
    api<Pending>(`/service-notes/pending?${q}`, { retry: 1, quiet: true })
      .then((next) => {
        if (id !== requestId.current) return
        setData({ ...next, period })
      })
      .catch(() => undefined)
  }, [period])

  useEffect(() => {
    const first = setTimeout(reload, 0)
    const timer = setInterval(reload, RECHECK_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
    // `today`: a medianoche "Hoy" ya es otro día
  }, [reload, today])
  useLiveRefresh(['ServiceNote', 'NoteItem', 'Client', 'Setting', 'WhatsAppMessage'], reload)

  // El aviso chico: una vez al día, si hay algo que hacer. Solo en Notas, y se quita al pasar a
  // otra pantalla: en "Nueva nota", con el cliente enfrente, taparía lo que se está llenando.
  const inNotes = useLocation().pathname === '/notes'
  const notice = useRef<string | null>(null)
  useEffect(() => {
    if (!inNotes) {
      if (notice.current) dismissToast(notice.current)
      notice.current = null
    } else if (data && data.open > 0 && firstTimeToday(today)) {
      notice.current = toast({
        title: pendingHeadline(data),
        description: pendingParts(data)
          .map((p) => p.text)
          .join(' · '),
        variant: 'info'
      })
    }
  }, [inNotes, data, today])

  const setPeriod = useCallback((p: Period): void => {
    choose(p)
    savePendingPeriod(p)
  }, [])
  const value = useMemo(
    () => ({ period, setPeriod, data, reload }),
    [period, setPeriod, data, reload]
  )
  return <PendingContext.Provider value={value}>{children}</PendingContext.Provider>
}
