/**
 * Ref para una barra fija abajo ("Guardar nota" y "Guardar" en Configuración). Mientras está en
 * pantalla deja su alto en `--bottom-bar`, para que:
 * - los avisos salgan arriba de ella y no tapen sus botones (Toaster), y
 * - el campo al que se llega con Enter o Tab no quede escondido detrás (<main> en App.tsx).
 */
export function bottomBarRef(el: HTMLElement | null): (() => void) | undefined {
  if (!el) return
  const root = document.documentElement
  const ro = new ResizeObserver(() =>
    root.style.setProperty('--bottom-bar', `${el.offsetHeight}px`)
  )
  ro.observe(el)
  return () => {
    ro.disconnect()
    root.style.removeProperty('--bottom-bar')
  }
}
