import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { CircleCheck, Loader2, MessageCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { api, isCancelledPin } from '@/lib/api'
import { formatPhone, onlyDigits } from '@/lib/format'
import { useServerEvent, useSystem } from '@/lib/system'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog'

interface WhatsAppStatusResponse {
  status: 'connecting' | 'connected' | 'disconnected'
  qr: string | null
  /** Con qué número está conectado (con lada de país) */
  number?: string | null
}

/** Lo que se ve: "conectando" (sola, con la sesión guardada) no es lo mismo que pedir el QR */
type View = 'checking' | 'connected' | 'scan' | 'connecting' | 'off'

function viewOf(s: WhatsAppStatusResponse | null): View {
  if (!s) return 'checking'
  if (s.status === 'connected') return 'connected'
  if (s.status === 'connecting') return s.qr ? 'scan' : 'connecting'
  return 'off'
}

const CHIP: Record<View, { label: string; className: string }> = {
  checking: {
    label: 'Revisando WhatsApp…',
    className: 'border-transparent text-muted-foreground'
  },
  connecting: {
    label: 'Conectando WhatsApp…',
    className: 'border-transparent text-muted-foreground'
  },
  connected: {
    label: 'WhatsApp conectado',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700'
  },
  scan: { label: 'Escanea el QR', className: 'border-amber-200 bg-amber-50 text-amber-700' },
  off: { label: 'WhatsApp no conectado', className: 'border-red-300 bg-red-50 text-red-800' }
}

export function WhatsAppStatus(): ReactElement {
  const [status, setStatus] = useState<WhatsAppStatusResponse | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Lo que se dice si "Conectar ahora" no funcionó */
  const [problem, setProblem] = useState<string | null>(null)

  const { connection } = useSystem()
  const ready = connection?.status === 'ready'

  // El estado llega en vivo (avisos del servidor). La consulta es solo al
  // conectar y como respaldo cada minuto.
  // No se abre solo: interrumpiría a quien está atendiendo en el mostrador.
  // El aviso del encabezado dice "Escanea el QR" y se abre al darle clic.
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    const poll = async (): Promise<void> => {
      try {
        const data = await api<WhatsAppStatusResponse>('/whatsapp/status', { quiet: true })
        if (!cancelled) setStatus(data)
      } catch {
        if (!cancelled) setStatus({ status: 'disconnected', qr: null })
      }
    }
    poll()
    const timer = setInterval(poll, 60_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [ready])

  useServerEvent((event) => {
    if (event.type !== 'whatsapp') return
    setStatus({
      status: event.status as WhatsAppStatusResponse['status'],
      qr: (event.qr as string | null) ?? null,
      number: (event.number as string | null) ?? null
    })
  })

  const view = viewOf(status)
  const { label, className } = CHIP[view]
  const spinning = view === 'checking' || view === 'connecting'

  async function connect(): Promise<void> {
    setBusy(true)
    setProblem(null)
    try {
      await api('/whatsapp/start', { method: 'POST' })
      const now = await api<WhatsAppStatusResponse>('/whatsapp/status', { quiet: true })
      setStatus(now)
      if (now.status === 'disconnected')
        setProblem('No se pudo conectar. Revisa que la PC principal tenga internet.')
    } catch (err) {
      if (!isCancelledPin(err))
        setProblem(err instanceof Error ? err.message : 'No se pudo conectar. Intenta otra vez.')
    } finally {
      setBusy(false)
    }
  }

  function changeOpen(next: boolean): void {
    setOpen(next)
    if (!next) setProblem(null)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`${label} · Ver WhatsApp del negocio`}
        aria-label={label}
        className={cn(
          'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold transition-colors',
          spinning ? 'hover:bg-accent' : 'hover:brightness-95',
          className
        )}
      >
        {spinning ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <MessageCircle className="size-4" aria-hidden />
        )}
        {/* Sin espacio, solo el ícono con su color (el texto queda al pasar el mouse) */}
        <span className="hidden @min-[52rem]/header:inline">{label}</span>
      </button>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-2xl">WhatsApp del negocio</DialogTitle>
            <DialogDescription className="text-base">
              De aquí salen los avisos a los clientes.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center gap-4 py-3 text-center" aria-live="polite">
            {view === 'connected' ? (
              <StatusFace
                icon={<CircleCheck />}
                className="bg-[#dff6dd] text-[#0f7b0f]"
                title="Conectado"
                text={
                  status?.number
                    ? `Los mensajes salen del ${formatPhone(onlyDigits(status.number).slice(-10))}.`
                    : 'Los mensajes a los clientes salen solos.'
                }
              />
            ) : view === 'scan' ? (
              <>
                <img
                  src={status?.qr ?? ''}
                  alt="Código QR de WhatsApp"
                  className="size-64 rounded-lg border border-border bg-white p-2"
                />
                <ol className="list-decimal space-y-1 pl-5 text-left text-base">
                  <li>Abre WhatsApp en el celular del negocio.</li>
                  <li>
                    Entra a <strong>Dispositivos vinculados → Vincular un dispositivo</strong>.
                  </li>
                  <li>Apunta la cámara a este código. Solo se hace una vez.</li>
                </ol>
              </>
            ) : view === 'off' && !busy ? (
              <StatusFace
                icon={<TriangleAlert />}
                className="bg-[#fde7e9] text-[#c42b1c]"
                title="No está conectado"
                text="Los mensajes se quedan guardados y salen cuando se conecte. El programa lo sigue intentando solo."
              />
            ) : (
              <StatusFace
                icon={<Loader2 className="animate-spin" />}
                className="bg-black/[0.05] text-foreground"
                title="Conectando con WhatsApp…"
                text="Puede tardar un minuto. Si pide el código QR, sale aquí mismo."
              />
            )}
          </div>
          {problem && view === 'off' && <InfoBar tone="error">{problem}</InfoBar>}

          <DialogFooter>
            {view === 'off' && (
              <Button onClick={() => void connect()} disabled={busy}>
                {busy ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : (
                  <RefreshCw aria-hidden />
                )}
                {busy ? 'Conectando…' : 'Conectar ahora'}
              </Button>
            )}
            <Button variant="outline" onClick={() => changeOpen(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** El estado en grande: círculo de color, qué pasa y qué significa */
function StatusFace({
  icon,
  className,
  title,
  text
}: Readonly<{
  icon: ReactNode
  className: string
  title: string
  text: string
}>): ReactElement {
  return (
    <>
      <span
        className={cn(
          'flex size-16 items-center justify-center rounded-full [&_svg]:size-8',
          className
        )}
        aria-hidden
      >
        {icon}
      </span>
      <div>
        <p className="font-display text-xl font-semibold">{title}</p>
        <p className="mt-1 text-base text-muted-foreground">{text}</p>
      </div>
    </>
  )
}
