import { useEffect, useRef, useState } from 'react'
import { useActivity } from '@/lib/activity'

/** Para lo rápido no parpadea: se muestra si tarda más que esto… */
const SHOW_AFTER_MS = 250
/** …y, una vez visible, se queda al menos esto para alcanzar a leerlo */
const MIN_VISIBLE_MS = 600

/**
 * "Guardando…", "Cargando…", "Imprimiendo…": lo que el programa está haciendo, siempre
 * en el encabezado, con la barrita que va y viene de Windows 11 en la orilla de abajo.
 */
export function useVisibleActivity(): string | null {
  const activity = useActivity()
  const [shown, setShown] = useState<string | null>(null)
  const shownAt = useRef(0)

  useEffect(() => {
    if (activity) {
      // Si ya se ve, solo cambia el texto; si no, espera un poquito
      const wait = shownAt.current ? 0 : SHOW_AFTER_MS
      const t = setTimeout(() => {
        if (!shownAt.current) shownAt.current = Date.now()
        setShown(activity)
      }, wait)
      return () => clearTimeout(t)
    }
    if (!shownAt.current) return
    const left = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current))
    const t = setTimeout(() => {
      shownAt.current = 0
      setShown(null)
    }, left)
    return () => clearTimeout(t)
  }, [activity])

  return shown
}
