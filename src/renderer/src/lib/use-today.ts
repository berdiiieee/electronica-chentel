import { useEffect, useState } from 'react'
import { dayKey } from '@/lib/period'

/**
 * El día de hoy ("2026-12-31"); cambia solo al pasar la medianoche. Con el programa abierto de un
 * día para otro, "Hoy" y "Esta semana" siguen siendo los de verdad.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => dayKey(new Date()))
  useEffect(() => {
    const check = (): void => setToday(dayKey(new Date()))
    const timer = setInterval(check, 60_000)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [])
  return today
}
