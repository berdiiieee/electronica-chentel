import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { AlertTriangle, Loader2, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

type ServerState = Awaited<ReturnType<typeof window.chentel.getServerState>>

/**
 * Muestra el estado del sistema interno: pantalla de "Iniciando…" la primera vez,
 * un aviso si se está reconectando y un error claro si no pudo arrancar.
 */
export function SystemGate({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  const [state, setState] = useState<ServerState | null>(null)
  const [wasReady, setWasReady] = useState(false)

  useEffect(() => {
    let alive = true
    window.chentel.getServerState().then((s) => alive && setState(s))
    const off = window.chentel.onServerState((s) => setState(s))
    return () => {
      alive = false
      off()
    }
  }, [])

  const ready = state?.status === 'ready'
  if (ready && !wasReady) setWasReady(true)

  if (state?.status === 'failed') {
    return (
      <FullScreen>
        <AlertTriangle className="size-14 text-destructive" aria-hidden />
        <h1 className="text-2xl font-bold">El sistema no pudo iniciar</h1>
        <p className="max-w-lg text-lg text-muted-foreground">
          Intenta de nuevo. Si vuelve a pasar, cierra el programa, ábrelo otra vez y, si sigue
          igual, avisa al encargado.
        </p>
        {state.error && (
          <p className="max-w-lg rounded-lg bg-muted px-4 py-2 font-mono text-sm text-muted-foreground">
            {state.error}
          </p>
        )}
        <Button size="lg" onClick={() => window.chentel.retryServer()}>
          <RotateCw aria-hidden /> Reintentar
        </Button>
      </FullScreen>
    )
  }

  if (!wasReady && !ready) {
    return (
      <FullScreen>
        <Loader2 className="size-12 animate-spin text-primary" aria-hidden />
        <p className="text-xl font-semibold">Iniciando Electrónica Chentel…</p>
      </FullScreen>
    )
  }

  return (
    <>
      {!ready && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-warning px-4 py-2 text-base font-semibold text-white"
        >
          <Loader2 className="size-5 animate-spin" aria-hidden /> Reconectando con el sistema…
        </div>
      )}
      {children}
    </>
  )
}

function FullScreen({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-5 bg-background px-8 text-center">
      {children}
    </div>
  )
}
