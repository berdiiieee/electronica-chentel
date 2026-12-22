import { createContext, useContext, useEffect, useRef } from 'react'

export type ConnectionState = Awaited<ReturnType<typeof window.chentel.getConnection>>
export type AppInfo = Awaited<ReturnType<typeof window.chentel.getAppInfo>>
export type ServerEvent = Parameters<Parameters<typeof window.chentel.onServerEvent>[0]>[0]

export interface SystemValue {
  connection: ConnectionState | null
  info: AppInfo | null
  /** La pantalla ya estuvo conectada alguna vez desde que se abrió */
  wasReady: boolean
}

export const SystemContext = createContext<SystemValue>({
  connection: null,
  info: null,
  wasReady: false
})

/** Avisos en vivo dentro de la pantalla (los reenvía main y también la reconexión). */
const listeners = new Set<(event: ServerEvent) => void>()
export function dispatchServerEvent(event: ServerEvent): void {
  for (const l of listeners) l(event)
}

export function useSystem(): SystemValue {
  return useContext(SystemContext)
}

export function useServerEvent(handler: (event: ServerEvent) => void): void {
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })
  useEffect(() => {
    const l = (e: ServerEvent): void => ref.current(e)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
}

/**
 * Vuelve a cargar los datos de la pantalla cuando cambian esas tablas, desde
 * esta PC o desde la otra. Ejemplo: useLiveRefresh(['ServiceNote', 'Client'], load)
 */
export function useLiveRefresh(entities: string[], reload: () => void): void {
  const key = entities.join(',')
  useServerEvent((event) => {
    if (event.type !== 'changes' || !Array.isArray(event.entities)) return
    const changed = event.entities as string[]
    if (changed.includes('*') || changed.some((e) => key.split(',').includes(e))) reload()
  })
}
