import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import {
  SystemContext,
  dispatchServerEvent,
  type AppInfo,
  type ConnectionState
} from '@/lib/system'

/** Estado de esta PC (conexión, modo) y avisos en vivo para toda la pantalla. */
export function SystemProvider({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  const [connection, setConnection] = useState<ConnectionState | null>(null)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [wasReady, setWasReady] = useState(false)
  const lastStatus = useRef<string | null>(null)

  useEffect(() => {
    let alive = true
    window.chentel.getConnection().then((s) => alive && setConnection(s))
    window.chentel.getAppInfo().then((i) => alive && setInfo(i))
    const offs = [
      window.chentel.onConnection(setConnection),
      window.chentel.onAppInfo(setInfo),
      window.chentel.onServerEvent(dispatchServerEvent)
    ]
    return () => {
      alive = false
      offs.forEach((off) => off())
    }
  }, [])

  useEffect(() => {
    const status = connection?.status ?? null
    // Al reconectar, las pantallas abiertas recargan sus datos (sin perder lo que se escribía)
    if (status === 'ready' && lastStatus.current && lastStatus.current !== 'ready') {
      dispatchServerEvent({ type: 'changes', entities: ['*'] })
    }
    lastStatus.current = status
  }, [connection?.status])

  const ready = connection?.status === 'ready'
  if (ready && !wasReady) setWasReady(true)

  return (
    <SystemContext.Provider value={{ connection, info, wasReady }}>
      {children}
    </SystemContext.Provider>
  )
}
