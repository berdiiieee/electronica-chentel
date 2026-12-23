import { createContext, useContext, useEffect } from 'react'

export interface AdminValue {
  /** Milisegundos que le quedan al permiso de encargado en esta PC (0 = bloqueado) */
  remainingMs: number
  /** Pide el PIN; resuelve true si se desbloqueó */
  requestAdmin: () => Promise<boolean>
  lock: () => Promise<void>
  /** Alarga el permiso mientras el encargado sigue trabajando (sin abrir el teclado) */
  keepAlive: () => void
  /** Vuelve a preguntar al servidor cuánto le queda al permiso */
  refresh: () => void
}

export const AdminContext = createContext<AdminValue>({
  remainingMs: 0,
  requestAdmin: async () => false,
  lock: async () => undefined,
  keepAlive: () => undefined,
  refresh: () => undefined
})

export function useAdmin(): AdminValue {
  return useContext(AdminContext)
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Mientras `active`, cualquier clic o tecla alarga el permiso del encargado (como mucho
 * una vez por minuto): así no se bloquea a media edición.
 */
export function useAdminKeepAlive(active: boolean): void {
  const { keepAlive } = useAdmin()
  useEffect(() => {
    if (!active) return
    const onActivity = (): void => keepAlive()
    window.addEventListener('pointerdown', onActivity, true)
    window.addEventListener('keydown', onActivity, true)
    return () => {
      window.removeEventListener('pointerdown', onActivity, true)
      window.removeEventListener('keydown', onActivity, true)
    }
  }, [active, keepAlive])
}
