import { useState, type ReactElement } from 'react'
import { CircleCheck, CircleX, Clock, MessageCircle } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { NOTICE_NAME } from '@/lib/messages'
import { cn } from '@/lib/utils'
import type { WhatsAppMessage } from '@/types'
import { MessageActions } from './MessageActions'

const MAX_ATTEMPTS = 5

/**
 * Historial de WhatsApp de la nota con el resultado real de cada aviso:
 * enviado, en camino (la cola reintenta sola) o falló (reintentar o mandarlo a mano).
 */
export function MessagesHistory({
  noteId,
  messages,
  onChanged
}: Readonly<{
  noteId: string
  messages: WhatsAppMessage[]
  onChanged: () => void
}>): ReactElement {
  const [open, setOpen] = useState<string | null>(null)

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
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base">
                  <Status m={m} />
                  <span className="text-muted-foreground">
                    {m.kind && NOTICE_NAME[m.kind] ? `Aviso ${NOTICE_NAME[m.kind]} · ` : ''}
                    {formatDateTime(m.sentAt ?? m.createdAt)}
                  </span>
                  <button
                    type="button"
                    className="cursor-pointer font-semibold text-foreground underline underline-offset-4 hover:text-primary-hover"
                    onClick={() => setOpen(expanded ? null : m.id)}
                  >
                    {expanded ? 'Ocultar mensaje' : 'Ver mensaje'}
                  </button>
                  {m.status !== 'sent' && !m.dismissedAt && (
                    <div className="ml-auto">
                      <MessageActions noteId={noteId} message={m} onChanged={onChanged} />
                    </div>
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
                      m.status === 'failed' && !m.dismissedAt
                        ? 'text-destructive'
                        : 'text-muted-foreground'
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
        <CircleCheck className="size-5" aria-hidden /> {m.manual ? 'Enviado a mano' : 'Enviado'}
      </span>
    )
  // Se canceló a propósito, o ya se le avisó por otro lado: no es algo por resolver
  if (m.status === 'failed' && m.dismissedAt)
    return (
      <span className="flex items-center gap-1.5 font-semibold text-muted-foreground">
        <CircleX className="size-5" aria-hidden /> No se envió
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
