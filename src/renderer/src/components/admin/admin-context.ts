import { createContext, useContext } from 'react'

export interface AdminValue {
  /** Milisegundos que le quedan al permiso de encargado en esta PC (0 = bloqueado) */
  remainingMs: number
  /** Pide el PIN; resuelve true si se desbloqueó */
  requestAdmin: () => Promise<boolean>
  lock: () => Promise<void>
}

export const AdminContext = createContext<AdminValue>({
  remainingMs: 0,
  requestAdmin: async () => false,
  lock: async () => undefined
})

export function useAdmin(): AdminValue {
  return useContext(AdminContext)
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
