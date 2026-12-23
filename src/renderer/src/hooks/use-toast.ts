import { useState, useEffect, useCallback } from 'react'

/** Un botón en el aviso, por ejemplo "Deshacer" */
export interface ToastAction {
  label: string
  onClick: () => void
}

export interface Toast {
  id: string
  title: string
  description?: string
  variant?: 'default' | 'destructive'
  action?: ToastAction
  /** Cuántas veces llegó el mismo aviso seguido (se muestra "×2" en vez de repetirlo) */
  count: number
}

const listeners: ((toasts: Toast[]) => void)[] = []
let toasts: Toast[] = []
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function dispatch(): void {
  listeners.forEach((l) => l([...toasts]))
}

let toastId = 0

/** Nunca más de 3 a la vez: antes se amontonaban y tapaban la pantalla. */
export const MAX_TOASTS = 3

/**
 * Cuánto se queda un aviso: más si tiene más texto (para que dé tiempo de leerlo).
 * Los de éxito, de 5 a 10 s; los de error, de 10 a 20 s. Mientras el ratón está
 * encima no se van.
 */
export function toastDuration(
  t: Pick<Toast, 'title' | 'description' | 'variant' | 'action'>
): number {
  const chars = t.title.length + (t.description?.length ?? 0)
  const isError = t.variant === 'destructive'
  // Con botón ("Deshacer") se queda más, para que dé tiempo de usarlo
  const base = isError ? 10_000 : t.action ? 10_000 : 5_000
  return Math.min(base + chars * 60, isError ? 20_000 : t.action ? 15_000 : 10_000)
}

function schedule(id: string, ms: number): void {
  clearTimeout(timers.get(id))
  timers.set(
    id,
    setTimeout(() => remove(id), ms)
  )
}

function drop(id: string): void {
  clearTimeout(timers.get(id))
  timers.delete(id)
  toasts = toasts.filter((t) => t.id !== id)
}

function remove(id: string): void {
  drop(id)
  dispatch()
}

export function toast(opts: Omit<Toast, 'id' | 'count'>): void {
  // El mismo aviso otra vez (mismo título, por ejemplo "Usaste 1: Capacitor" tres veces):
  // no se repite; se cuenta, se queda con el dato más nuevo ("Quedan 6") y vuelve a
  // empezar su tiempo
  // (Los que tienen botón no se juntan: cada "Deshacer" deshace lo suyo)
  const same = opts.action
    ? undefined
    : toasts.find(
        (t) =>
          !t.action &&
          t.title === opts.title &&
          (t.variant ?? 'default') === (opts.variant ?? 'default')
      )
  if (same) {
    const updated: Toast = { ...same, description: opts.description, count: same.count + 1 }
    toasts = [...toasts.filter((t) => t.id !== same.id), updated]
    schedule(same.id, toastDuration(updated))
    dispatch()
    return
  }

  const id = String(++toastId)
  const next: Toast = { id, ...opts, count: 1 }
  toasts = [...toasts, next]
  // Si ya son muchos, se va el más viejo (primero los de éxito, que importan menos)
  while (toasts.length > MAX_TOASTS) {
    const oldest = toasts.find((t) => t.variant !== 'destructive' && t.id !== id) ?? toasts[0]
    drop(oldest.id)
  }
  schedule(id, toastDuration(next))
  dispatch()
}

/** Con el ratón encima, los avisos no se van; al quitarlo les quedan unos segundos más. */
export function holdToasts(hold: boolean): void {
  for (const t of toasts) {
    if (hold) clearTimeout(timers.get(t.id))
    else schedule(t.id, Math.max(4_000, toastDuration(t) / 2))
  }
}

/** Quita un aviso (por ejemplo, después de usar su botón). */
export function dismissToast(id: string): void {
  remove(id)
}

export function useToast(): { toasts: Toast[]; dismiss: (id: string) => void } {
  const [state, setState] = useState<Toast[]>(toasts)

  useEffect(() => {
    listeners.push(setState)
    return () => {
      const idx = listeners.indexOf(setState)
      if (idx >= 0) listeners.splice(idx, 1)
    }
  }, [])

  const dismiss = useCallback((id: string) => remove(id), [])

  return { toasts: state, dismiss }
}

/**
 * Ref para una barra fija abajo (por ejemplo, la de "Guardar nota"): mientras está en
 * pantalla, los avisos salen arriba de ella y no tapan sus botones.
 */
export function toastLiftRef(el: HTMLElement | null): (() => void) | undefined {
  if (!el) return
  const root = document.documentElement
  const ro = new ResizeObserver(() =>
    root.style.setProperty('--toast-lift', `${el.offsetHeight}px`)
  )
  ro.observe(el)
  return () => {
    ro.disconnect()
    root.style.removeProperty('--toast-lift')
  }
}
