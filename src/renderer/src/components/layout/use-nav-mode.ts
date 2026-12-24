import { useCallback, useEffect, useState } from 'react'

/**
 * Cuánto mide la ventana en "letras" (rem): con letra más grande, el menú se reduce antes.
 * A partir de este ancho cabe el menú completo junto a las tablas.
 */
const WIDE_REM = 92
const COLLAPSED_KEY = 'chentel-nav-collapsed'

export type NavMode = 'expanded' | 'compact' | 'overlay'

function isWide(): boolean {
  const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  return window.innerWidth / rootPx >= WIDE_REM
}

/**
 * Cómo va el menú de la izquierda, como en Windows 11:
 * - "expanded": completo (hay espacio y no se pidió reducirlo);
 * - "compact": solo íconos (ventana angosta, o se pidió reducirlo con ☰);
 * - "overlay": completo encima de la pantalla, abierto con ☰ cuando no hay espacio.
 */
export function useNavMode(): { mode: NavMode; toggle: () => void; close: () => void } {
  const [wide, setWide] = useState(isWide)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const update = (): void => setWide(isWide())
    window.addEventListener('resize', update)
    // El tamaño de letra se cambia en Configuración (atributo de <html>)
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributeFilter: ['data-font-size'] })
    return () => {
      window.removeEventListener('resize', update)
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      // Con una ventana encima, Esc es de la ventana; y aquí solo cierra el menú, sin regresar
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const toggle = useCallback(() => {
    if (wide) {
      setCollapsed((c) => {
        localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1')
        return !c
      })
      setOpen(false)
    } else setOpen((o) => !o)
  }, [wide])

  const close = useCallback(() => setOpen(false), [])

  const mode: NavMode = wide && !collapsed ? 'expanded' : open ? 'overlay' : 'compact'
  return { mode, toggle, close }
}
