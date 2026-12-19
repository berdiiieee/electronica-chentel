import { useState, useEffect, useCallback } from 'react'

export interface Toast {
  id: string
  title: string
  description?: string
  variant?: 'default' | 'destructive'
}

const listeners: ((toasts: Toast[]) => void)[] = []
let toasts: Toast[] = []

function dispatch() {
  listeners.forEach((l) => l([...toasts]))
}

let toastId = 0

export function toast(opts: Omit<Toast, 'id'>) {
  const id = String(++toastId)
  toasts = [...toasts, { id, ...opts }]
  dispatch()

  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    dispatch()
  }, 3500)
}

export function useToast() {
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
