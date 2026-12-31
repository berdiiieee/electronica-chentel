import type { ReactElement } from 'react'
import { BellRing, CircleX, Clock } from 'lucide-react'
import { formatDate } from '@/lib/format'
import { useWhatsAppConnected } from '@/lib/use-whatsapp'
import type { NoteItem, WhatsAppMessage } from '@/types'
import { MessageActions } from './MessageActions'

/**
 * Qué pasó con el aviso del aparato. Solo dice "Se le avisó" si de verdad salió (antes lo decía
 * aunque hubiera fallado); si no salió, dice por qué y deja resolverlo ahí mismo.
 */
export function ItemNotice({
  item,
  message,
  onChanged
}: Readonly<{
  item: NoteItem
  /** Su último aviso. null: no se le ha avisado, o es de antes de la 1.0.9 */
  message: WhatsAppMessage | null
  onChanged: () => void
}>): ReactElement | null {
  const connected = useWhatsAppConnected()
  const reminder = message?.kind === 'reminder'

  if (message?.status === 'failed' && !message.dismissedAt)
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-[#c42b1c]/25 bg-[#fde7e9] px-4 py-3">
        <p className="flex items-center gap-2 text-base text-foreground">
          <CircleX className="size-5 shrink-0 text-[#c42b1c]" aria-hidden />
          <span>
            <strong className="font-semibold">
              {message.manual
                ? 'Falta confirmar el aviso.'
                : reminder
                  ? 'No se le pudo mandar el recordatorio.'
                  : 'No se le pudo avisar.'}
            </strong>{' '}
            {message.errorMessage}
          </span>
        </p>
        <MessageActions
          noteId={message.serviceNoteId}
          message={message}
          dismissible
          onChanged={onChanged}
        />
      </div>
    )

  if (message?.status === 'pending')
    return (
      <Line icon={<Clock className="size-4 shrink-0" aria-hidden />}>
        {connected === false
          ? `${reminder ? 'Recordatorio' : 'Aviso'} esperando a que se conecte WhatsApp`
          : reminder
            ? 'Recordatorio en camino'
            : 'Aviso en camino'}
      </Line>
    )

  const parts: string[] = []
  if (item.notifiedAt)
    parts.push(
      `Se le avisó el ${formatDate(item.notifiedAt)}${message?.manual && !reminder ? ' (a mano)' : ''}`
    )
  if (item.remindedAt) {
    const n = item.reminderCount ?? 1
    parts.push(
      `Último recordatorio el ${formatDate(item.remindedAt)}${n > 1 ? ` (${n} en total)` : ''}`
    )
  }
  if (parts.length === 0) return null
  return (
    <Line icon={<BellRing className="size-4 shrink-0" aria-hidden />}>{parts.join(' · ')}</Line>
  )
}

function Line({
  icon,
  children
}: Readonly<{ icon: ReactElement; children: string }>): ReactElement {
  return (
    <p className="-mt-2 flex items-center gap-2 text-base text-muted-foreground">
      {icon}
      {children}
    </p>
  )
}
