import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { ArrowUpCircle, Link2Off, Loader2, TriangleAlert, WifiOff } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useSystem } from '@/lib/system'
import Setup from '@/pages/Setup'
import { UpdateThisPc } from '@/components/update/UpdateThisPc'
import { RetryButton } from './RetryButton'
import { StartingScreen, StatusScreen } from './StatusScreen'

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
  const [tries, setTries] = useState(0)
  const status = connection?.status
  const isPrincipal = info?.mode === 'principal'

  // En la principal hay que confirmar que la configuración inicial terminó
  useEffect(() => {
    if (status !== 'ready' || !isPrincipal || setupDone) return
    let again: ReturnType<typeof setTimeout> | undefined
    api<{ setupDone: boolean }>('/setup/status')
      .then((s) => setSetupDone(s.setupDone))
      .catch(() => {
        // Se vuelve a preguntar solo: si no, se quedaría en "Iniciando…" para siempre
        setSetupDone(null)
        again = setTimeout(() => setTries((n) => n + 1), 2000)
      })
    return () => clearTimeout(again)
  }, [status, isPrincipal, setupDone, tries])

  if (!connection || !info) return <Starting />

  if (status === 'setup') return <Setup onDone={() => setSetupDone(true)} />

  if (status === 'failed') {
    // La base es de una versión más nueva (por ejemplo, se reinstaló una vieja): actualizar
    if (connection.error?.includes('versión más nueva')) {
      return (
        <StatusScreen
          icon={ArrowUpCircle}
          tone="warning"
          title="Hay que actualizar el programa en esta PC"
        >
          <p>{connection.error}</p>
          <UpdateThisPc isPrincipal={isPrincipal} />
        </StatusScreen>
      )
    }
    return (
      <StatusScreen
        icon={TriangleAlert}
        tone="error"
        title="El sistema no pudo iniciar"
        actions={<RetryButton label="Reintentar" stillText="Sigue sin iniciar." />}
      >
        <p>
          Intenta de nuevo. Si vuelve a pasar, cierra el programa, ábrelo otra vez y, si sigue
          igual, avisa al encargado.
        </p>
        {connection.error && <Detail>{connection.error}</Detail>}
      </StatusScreen>
    )
  }

  if (status === 'unlinked') return <Unlinked principalName={connection.principalName} />

  if (status === 'mismatch') {
    return (
      <StatusScreen
        icon={ArrowUpCircle}
        tone="warning"
        title="Las dos PCs tienen versiones distintas"
        actions={
          <RetryButton
            label="Revisar de nuevo"
            stillText="Siguen con versiones distintas."
            variant="outline"
          />
        }
      >
        <p>
          {connection.gap === 'behind'
            ? `Esta PC tiene una versión más vieja que la PC principal (${connection.principalName}). Actualízala para seguir trabajando; después se conecta sola.`
            : connection.gap === 'ahead'
              ? `Esta PC tiene una versión más nueva que la PC principal (${connection.principalName}). Actualiza la PC ${connection.principalName}: ábrela y dale “Reiniciar y actualizar” en el aviso de arriba (o cierra y abre el programa ahí). Después esta pantalla se conecta sola.`
              : `Esta PC tiene otra versión del programa que la PC principal (${connection.principalName}). Actualiza las dos para que tengan la misma versión; después esta pantalla se conecta sola.`}
        </p>
        <Detail>
          Principal: {connection.principal.version} · {connection.principal.schema}
          <br />
          Esta PC: {connection.local.version} · {connection.local.schema}
        </Detail>
        {connection.gap === 'behind' && (
          <UpdateThisPc principalName={connection.principalName} isPrincipal={false} />
        )}
      </StatusScreen>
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
          className="fixed inset-x-0 top-0 z-50 flex min-h-16 items-center justify-center gap-3 border-b-2 border-[#9d5d00] bg-[#fff4ce] px-6 py-3 text-lg font-semibold text-foreground shadow-md"
        >
          <WifiOff className="size-6 shrink-0 text-warning" aria-hidden />
          {status === 'offline'
            ? `Sin conexión con la PC principal (${connection.principalName}). Reintentando…`
            : 'Reconectando con el sistema…'}
          <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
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
    <StartingScreen
      text={
        principalName
          ? `Conectando con la PC principal (${principalName})…`
          : 'Iniciando Electrónica Chentel…'
      }
    />
  )
}

/** Texto técnico (versión, error tal cual), para soporte */
function Detail({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <p className="rounded-lg bg-muted px-4 py-2 font-mono text-sm break-words text-muted-foreground">
      {children}
    </p>
  )
}

function WaitingPrincipal({ name }: Readonly<{ name: string }>): ReactElement {
  return (
    <StatusScreen
      icon={WifiOff}
      tone="warning"
      title={`Esperando a la PC principal (${name})`}
      actions={
        <RetryButton
          label="Reintentar ahora"
          stillText="Todavía no responde. Se sigue intentando sola."
        />
      }
    >
      <p>
        Revisa que la PC principal esté prendida y con el programa abierto. Esta pantalla se conecta
        sola en cuanto la encuentre.
      </p>
      <p className="flex items-center gap-2.5 text-base font-semibold text-foreground">
        <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden /> Buscándola en la red…
      </p>
    </StatusScreen>
  )
}

function Unlinked({ principalName }: Readonly<{ principalName: string }>): ReactElement {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function linkAgain(): Promise<void> {
    setBusy(true)
    setError(null)
    // Si sale bien, la app cambia sola al asistente para enlazarla
    const r = await window.chentel.unlinkSelf()
    setBusy(false)
    if (!r.ok) setError(r.error ?? 'No se pudo. Cierra el programa, ábrelo e intenta otra vez.')
  }

  return (
    <StatusScreen
      icon={Link2Off}
      tone="error"
      title="Esta PC fue desenlazada"
      actions={
        <Button size="lg" disabled={busy} onClick={() => void linkAgain()}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {busy ? 'Preparando…' : 'Enlazar de nuevo'}
        </Button>
      }
    >
      <p>
        La PC principal ({principalName}) ya no acepta a esta computadora. Para volver a usarla,
        enlázala de nuevo con un código que da la PC principal.
      </p>
      {error && <InfoBar tone="error">{error}</InfoBar>}
    </StatusScreen>
  )
}
