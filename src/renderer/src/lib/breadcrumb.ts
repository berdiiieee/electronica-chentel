import { useEffect, useSyncExternalStore } from 'react'

/** Un paso de la ruta del encabezado ("Notas › ID-1012"); con `to`, se puede regresar ahí. */
export interface Crumb {
  label: string
  /** Para saber en qué sección se está sin depender del texto */
  id?: string
  to?: string
}

let crumbs: Crumb[] | null = null
const listeners = new Set<() => void>()

function setCrumbs(next: Crumb[] | null): void {
  crumbs = next
  for (const l of listeners) l()
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** La ruta que puso la pantalla abierta (null = el título normal de la pantalla). */
export function useCrumbs(): Crumb[] | null {
  return useSyncExternalStore(subscribe, () => crumbs)
}

/**
 * Pone la ruta del encabezado mientras la pantalla está abierta, como en la Configuración
 * de Windows 11 ("Sistema › Pantalla"). Al salir, se quita sola.
 */
export function useBreadcrumb(items: Crumb[] | null): void {
  const key = items ? JSON.stringify(items) : ''
  useEffect(() => {
    setCrumbs(key ? (JSON.parse(key) as Crumb[]) : null)
    return () => setCrumbs(null)
  }, [key])
}
