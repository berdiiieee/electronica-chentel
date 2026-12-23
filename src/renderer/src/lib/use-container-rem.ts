import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * Ancho en rem de la caja donde está un elemento (su `parentElement`). Las tablas lo
 * usan para quitar columnas cuando no caben (ventana chica o letra Grande), en vez de
 * aplastar las importantes. Da 0 mientras no se ha medido.
 */
export function useContainerRem(ref: RefObject<HTMLElement | null>): number {
  const [rem, setRem] = useState(0)
  useLayoutEffect(() => {
    const box = ref.current?.parentElement
    if (!box) return
    const measure = (): void => {
      const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      setRem(box.clientWidth / root)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [ref])
  return rem
}
