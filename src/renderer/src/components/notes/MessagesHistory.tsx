import { useState, type ReactElement } from 'react'
import { CircleCheck, CircleX, Clock, MessageCircle, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import type { WhatsAppMessage } from '@/types'

const MAX_ATTEMPTS = 5

/**
 * Historial de WhatsApp de la nota con el resultado real de cada aviso:
 * enviado, en camino (la cola reintenta sola) o falló (con "Reintentar").
 */
export function MessagesHistory({
  noteId,
  messages
}: Readonly<{ noteId: string; messages: WhatsAppMessage[] }>): ReactElement {
  const [retrying, setRetrying] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  async function retry(m: WhatsAppMessage): Promise<void> {
    setRetrying(m.id)
    try {
      const r = await api<{ sent: boolean; status: string; error: string | null }>(
        `/service-notes/${noteId}/messages/${m.id}/retry`,
        { method: 'POST' }
      )
      if (r.sent) toast({ title: 'Mensaje enviado' })
      else if (r.status === 'pending')
        toast({ title: 'Aviso en camino', description: r.error ?? 'Se seguirá intentando solo.' })
      else
        toast({
          title: 'No se pudo enviar',
          description: r.error ?? undefined,
          variant: 'destructive'
        })
    } catch (err) {
      toast({
        title: 'No se pudo reintentar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    } finally {
      setRetrying(null)
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card px-6 py-5">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
        <MessageCircle className="size-5 text-success" aria-hidden /> Mensajes de WhatsApp
      </h2>
      {messages.length === 0 ? (
        <p className="text-base text-muted-foreground">No se han mandado mensajes de esta nota.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {messages.map((m) => {
            const firstLine = m.message.split('\n').find((l) => l.trim()) ?? ''
            const expanded = open === m.id
            return (
              <li key={m.id} className="flex flex-col gap-1 py-3">
                <div className="flex items-center gap-3 text-base">
                  <Status m={m} />
                  <span className="text-muted-foreground">
                    {formatDateTime(m.sentAt ?? m.createdAt)}
                  </span>
                  <button
                    type="button"
                    className="cursor-pointer font-semibold text-foreground underline underline-offset-4 hover:text-primary-hover"
                    onClick={() => setOpen(expanded ? null : m.id)}
                  >
                    {expanded ? 'Ocultar mensaje' : 'Ver mensaje'}
                  </button>
                  {m.status === 'failed' && (
                    <Button
                      variant="outline"
                      className="ml-auto"
                      disabled={retrying === m.id}
                      onClick={() => void retry(m)}
                    >
                      <RotateCw aria-hidden /> {retrying === m.id ? 'Reintentando…' : 'Reintentar'}
                    </Button>
                  )}
                </div>
                {expanded ? (
                  <p className="rounded-lg bg-secondary px-4 py-3 text-base whitespace-pre-line">
                    {m.message}
                  </p>
                ) : (
                  <p className="truncate text-base text-muted-foreground">{firstLine}</p>
                )}
                {m.status !== 'sent' && m.errorMessage && (
                  <p
                    className={cn(
                      'text-sm',
                      m.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'
                    )}
                  >
                    {m.errorMessage}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Status({ m }: Readonly<{ m: WhatsAppMessage }>): ReactElement {
  if (m.status === 'sent')
    return (
      <span className="flex items-center gap-1.5 font-semibold text-success">
        <CircleCheck className="size-5" aria-hidden /> Enviado
      </span>
    )
  if (m.status === 'failed')
    return (
      <span className="flex items-center gap-1.5 font-semibold text-destructive">
        <CircleX className="size-5" aria-hidden /> No se envió
      </span>
    )
  return (
    <span className="flex items-center gap-1.5 font-semibold text-foreground">
      <Clock className="size-5" aria-hidden /> En camino
      {m.attempts > 0 && (
        <span className="font-normal text-muted-foreground">
          (intento {m.attempts} de {MAX_ATTEMPTS})
        </span>
      )}
    </span>
  )
}
