import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useLiveRefresh } from '@/lib/system'

/** Cada cuánto se vuelve a revisar aunque nada cambie (los días pasan solos) */
const RECHECK_MS = 15 * 60 * 1000

/**
 * Cuántos clientes ya deberían haber pasado por su equipo listo (para el aviso en el
 * menú y en Notas). Solo avisa: el recordatorio se manda a mano.
 */
export function useReminderCount(): { remind: number; days: number; reload: () => void } {
  const [state, setState] = useState({ remind: 0, days: 7 })
  const reload = useCallback((): void => {
    api<{ remind?: number; remindDays?: number }>('/service-notes/counts', {
      retry: 1,
      quiet: true
    })
      .then((c) => setState({ remind: c.remind ?? 0, days: c.remindDays ?? 7 }))
      .catch(() => undefined)
  }, [])
  useEffect(() => {
    const first = setTimeout(reload, 0)
    const timer = setInterval(reload, RECHECK_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [reload])
  useLiveRefresh(['ServiceNote', 'NoteItem', 'Setting'], reload)
  return { ...state, reload }
}
