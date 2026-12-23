import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { AlertTriangle, ArrowUpCircle, Link2Off, Loader2, RotateCw, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useSystem } from '@/lib/system'
import Setup from '@/pages/Setup'
import { UpdateThisPc } from '@/components/update/UpdateThisPc'

/**
 * Decide qué se ve según el estado de esta PC:
 * - sin configurar → asistente inicial;
 * - arrancando → "Iniciando…";
 * - la principal no responde (PC secundaria) → aviso y espera;
 * - desenlazada → explicación y botón para enlazar de nuevo;
 * - lista → la app. Si después se pierde la conexión, aviso fijo arriba y
 *   todo desactivado hasta que vuelva sola.
 */
export function SystemGate({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  const { connection, info, wasReady } = useSystem()
  const [setupDone, setSetupDone] = useState<boolean | null>(null)
  const status = connection?.status
  const isPrincipal = info?.mode === 'principal'

  // En la principal hay que confirmar que la configuración inicial terminó
  useEffect(() => {
    if (status !== 'ready' || !isPrincipal || setupDone) return
    api<{ setupDone: boolean }>('/setup/status')
      .then((s) => setSetupDone(s.setupDone))
      .catch(() => setSetupDone(null))
  }, [status, isPrincipal, setupDone])

  if (!connection || !info) return <Starting />

  if (status === 'setup') return <Setup onDone={() => setSetupDone(true)} />

  if (status === 'failed') {
    // La base es de una versión más nueva (por ejemplo, se reinstaló una vieja): actualizar
    if (connection.error?.includes('versión más nueva')) {
      return (
        <FullScreen>
          <ArrowUpCircle className="size-14 text-warning" aria-hidden />
          <h1 className="text-2xl font-bold">Hay que actualizar el programa en esta PC</h1>
          <p className="max-w-lg text-lg text-muted-foreground">{connection.error}</p>
          <UpdateThisPc isPrincipal={isPrincipal} />
        </FullScreen>
      )
    }
    return (
      <FullScreen>
        <AlertTriangle className="size-14 text-destructive" aria-hidden />
        <h1 className="text-2xl font-bold">El sistema no pudo iniciar</h1>
        <p className="max-w-lg text-lg text-muted-foreground">
          Intenta de nuevo. Si vuelve a pasar, cierra el programa, ábrelo otra vez y, si sigue
          igual, avisa al encargado.
        </p>
        {connection.error && (
          <p className="max-w-lg rounded-lg bg-muted px-4 py-2 font-mono text-sm text-muted-foreground">
            {connection.error}
          </p>
        )}
        <Button size="lg" onClick={() => window.chentel.retry()}>
          <RotateCw aria-hidden /> Reintentar
        </Button>
      </FullScreen>
    )
  }

  if (status === 'unlinked') return <Unlinked principalName={connection.principalName} />

  if (status === 'mismatch') {
    return (
      <FullScreen>
        <ArrowUpCircle className="size-14 text-warning" aria-hidden />
        <h1 className="text-2xl font-bold">Las dos PCs tienen versiones distintas</h1>
        <p className="max-w-lg text-lg text-muted-foreground">
          {connection.gap === 'behind'
            ? `Esta PC tiene una versión más vieja que la PC principal (${connection.principalName}). Actualízala para seguir trabajando; después se conecta sola.`
            : connection.gap === 'ahead'
              ? `Esta PC tiene una versión más nueva que la PC principal (${connection.principalName}). Actualiza la PC ${connection.principalName}: ábrela y dale “Reiniciar y actualizar” en el aviso de arriba (o cierra y abre el programa ahí). Después esta pantalla se conecta sola.`
              : `Esta PC tiene otra versión del programa que la PC principal (${connection.principalName}). Actualiza las dos para que tengan la misma versión; después esta pantalla se conecta sola.`}
        </p>
        <p className="rounded-lg bg-muted px-4 py-2 font-mono text-sm text-muted-foreground">
          Principal: {connection.principal.version} · {connection.principal.schema}
          <br />
          Esta PC: {connection.local.version} · {connection.local.schema}
        </p>
        {connection.gap === 'behind' && (
          <UpdateThisPc principalName={connection.principalName} isPrincipal={false} />
        )}
        <Button size="lg" variant="outline" onClick={() => window.chentel.retry()}>
          <RotateCw aria-hidden /> Revisar de nuevo
        </Button>
      </FullScreen>
    )
  }

  if (!wasReady) {
    if (status === 'offline') return <WaitingPrincipal name={connection.principalName} />
    return (
      <Starting principalName={info.mode === 'secundaria' ? info.principal?.name : undefined} />
    )
  }

  if (isPrincipal && setupDone === false) {
    return <Setup resume onDone={() => setSetupDone(true)} />
  }
  if (isPrincipal && setupDone === null && status === 'ready') return <Starting />

  const offline = status !== 'ready'
  return (
    <>
      {offline && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-warning px-4 py-2.5 text-lg font-semibold text-white"
        >
          {status === 'offline' ? (
            <>
              <WifiOff className="size-5" aria-hidden />
              Sin conexión con la PC principal ({connection.principalName}). Reintentando…
            </>
          ) : (
            <>
              <Loader2 className="size-5 animate-spin" aria-hidden /> Reconectando con el sistema…
            </>
          )}
        </div>
      )}
      {/* Sin conexión se desactivan todos los botones y campos de una vez */}
      <fieldset disabled={offline} className="contents" aria-busy={offline} data-offline={offline}>
        {children}
      </fieldset>
    </>
  )
}

function Starting({ principalName }: Readonly<{ principalName?: string }>): ReactElement {
  return (
    <FullScreen>
      <Loader2 className="size-12 animate-spin text-primary" aria-hidden />
      <p className="text-xl font-semibold">
        {principalName
          ? `Conectando con la PC principal (${principalName})…`
          : 'Iniciando Electrónica Chentel…'}
      </p>
    </FullScreen>
  )
}

function WaitingPrincipal({ name }: Readonly<{ name: string }>): ReactElement {
  return (
    <FullScreen>
      <WifiOff className="size-14 text-warning" aria-hidden />
      <h1 className="text-2xl font-bold">Esperando a la PC principal ({name})</h1>
      <p className="max-w-lg text-lg text-muted-foreground">
        Revisa que la PC principal esté prendida y con el programa abierto. Esta pantalla se conecta
        sola en cuanto la encuentre.
      </p>
      <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
      <Button size="lg" variant="outline" onClick={() => window.chentel.retry()}>
        <RotateCw aria-hidden /> Reintentar ahora
      </Button>
    </FullScreen>
  )
}

function Unlinked({ principalName }: Readonly<{ principalName: string }>): ReactElement {
  const [busy, setBusy] = useState(false)
  return (
    <FullScreen>
      <Link2Off className="size-14 text-destructive" aria-hidden />
      <h1 className="text-2xl font-bold">Esta PC fue desenlazada</h1>
      <p className="max-w-lg text-lg text-muted-foreground">
        La PC principal ({principalName}) ya no acepta a esta computadora. Para volver a usarla,
        enlázala de nuevo con un código que da la PC principal.
      </p>
      <Button
        size="lg"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await window.chentel.unlinkSelf()
          setBusy(false)
        }}
      >
        Enlazar de nuevo
      </Button>
    </FullScreen>
  )
}

function FullScreen({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-5 bg-background px-8 text-center">
      {children}
    </div>
  )
}
