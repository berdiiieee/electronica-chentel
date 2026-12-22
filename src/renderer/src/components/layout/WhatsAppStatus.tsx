import { useEffect, useState, type ReactElement } from 'react'
import { MessageCircle, RefreshCw } from 'lucide-react'
import { api, isCancelledPin } from '@/lib/api'
import { useServerEvent, useSystem } from '@/lib/system'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog'

interface WhatsAppStatusResponse {
  status: 'connecting' | 'connected' | 'disconnected'
  qr: string | null
}

export function WhatsAppStatus(): ReactElement {
  const [status, setStatus] = useState<WhatsAppStatusResponse | null>(null)
  const [open, setOpen] = useState(false)
  const [restarting, setRestarting] = useState(false)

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
        const data = await api<WhatsAppStatusResponse>('/whatsapp/status')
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
      qr: (event.qr as string | null) ?? null
    })
  })

  const color =
    status?.status === 'connected'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : status?.status === 'connecting'
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : 'border-red-300 bg-red-50 text-red-800'

  const label =
    status?.status === 'connected'
      ? 'WhatsApp conectado'
      : status?.status === 'connecting'
        ? 'Escanea el QR'
        : 'WhatsApp no conectado'

  async function handleRestart(): Promise<void> {
    setRestarting(true)
    try {
      await api('/whatsapp/start', { method: 'POST' })
      setOpen(true)
    } catch (err) {
      if (!isCancelledPin(err)) setOpen(true)
    }
    setRestarting(false)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-base font-semibold transition-colors hover:bg-accent"
      >
        <MessageCircle className="size-5" aria-hidden />
        <span className={`inline-flex items-center rounded-full border px-3 py-1 ${color}`}>
          {label}
        </span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>WhatsApp del negocio</DialogTitle>
          </DialogHeader>

          {status?.status === 'connected' ? (
            <div className="flex flex-col items-center gap-3 py-4">
              <Badge
                variant="outline"
                className="border-emerald-200 bg-emerald-50 text-emerald-700"
              >
                Conectado
              </Badge>
              <p className="text-center text-sm text-muted-foreground">
                El número del negocio está conectado y enviará los mensajes a los clientes.
              </p>
            </div>
          ) : status?.status === 'connecting' && status.qr ? (
            <div className="flex flex-col items-center gap-3 py-4">
              <img
                src={status.qr}
                alt="Código QR de WhatsApp"
                className="h-56 w-56 rounded-lg border border-border bg-white p-2"
              />
              <p className="text-center text-sm text-muted-foreground">
                Escanea el código QR con el WhatsApp del negocio (WhatsApp → Dispositivos vinculados
                → Vincular dispositivo). Solo se hace una vez.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-4">
              <MessageCircle className="h-10 w-10 text-muted-foreground" />
              <p className="text-center text-sm text-muted-foreground">
                WhatsApp no está conectado. Haz clic en &quot;Conectar&quot; para mostrar el código
                QR.
              </p>
            </div>
          )}

          <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between">
            {status?.status === 'connected' ? null : (
              <Button
                variant="outline"
                className="text-sm"
                onClick={handleRestart}
                disabled={restarting}
              >
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                {restarting ? 'Conectando...' : 'Conectar'}
              </Button>
            )}
            <Button variant="ghost" className="text-sm" onClick={() => setOpen(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
