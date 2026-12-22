import { useState, useEffect, useCallback } from 'react'

export interface Toast {
  id: string
  title: string
  description?: string
  variant?: 'default' | 'destructive'
}

const listeners: ((toasts: Toast[]) => void)[] = []
let toasts: Toast[] = []

function dispatch(): void {
  listeners.forEach((l) => l([...toasts]))
}

let toastId = 0

/** Los avisos de éxito se van solos a los 5 s; los de error se quedan hasta cerrarlos. */
const SUCCESS_DURATION_MS = 5000

export function toast(opts: Omit<Toast, 'id'>): void {
  const id = String(++toastId)
  toasts = [...toasts, { id, ...opts }]
  dispatch()

  if (opts.variant !== 'destructive') {
    setTimeout(() => {
      toasts = toasts.filter((t) => t.id !== id)
      dispatch()
    }, SUCCESS_DURATION_MS)
  }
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

  const dismiss = useCallback((id: string) => {
    toasts = toasts.filter((t) => t.id !== id)
    dispatch()
  }, [])

  return { toasts: state, dismiss }
}
