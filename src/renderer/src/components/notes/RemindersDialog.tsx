import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { BellRing, Check, Loader2 } from 'lucide-react'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { formatDate, formatPhone } from '@/lib/format'
import { daysLabel, daysSince } from '@/lib/notes'
import type { ReminderList, ReminderNote } from '@/types'

type SendState = 'sending' | 'sent' | 'failed'

/**
 * Clientes que ya saben que su equipo está listo y no han pasado. Nada se manda solo:
 * cada recordatorio sale cuando alguien le da clic.
 */
export function RemindersDialog({ onClose }: Readonly<{ onClose: () => void }>): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const [data, setData] = useState<ReminderList | null>(null)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<Record<string, SendState>>({})
  const [sendingAll, setSendingAll] = useState(false)

  const load = useCallback((): void => {
    api<ReminderList>('/service-notes/reminders')
      .then((d) => {
        setData(d)
        setError('')
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'No se pudo cargar la lista'))
  }, [])
  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  async function send(note: ReminderNote): Promise<boolean> {
    setSent((s) => ({ ...s, [note.id]: 'sending' }))
    try {
      await api(`/service-notes/${note.id}/remind`, { method: 'POST', body: '{}' })
      setSent((s) => ({ ...s, [note.id]: 'sent' }))
      return true
    } catch (err) {
      setSent((s) => ({ ...s, [note.id]: 'failed' }))
      toast({
        title: `No se mandó el recordatorio de ${note.ticketNumber}`,
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
      return false
    }
  }

  const rows = data?.notes ?? []
  const pending = rows.filter((n) => n.phone && !sent[n.id])

  async function sendAll(): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar ${pending.length} recordatorios por WhatsApp?`,
      description: 'A cada cliente le llega un mensaje con lo que tiene listo para recoger.',
      confirmLabel: `Mandar ${pending.length}`
    })
    if (!ok) return
    setSendingAll(true)
    let count = 0
    // Uno por uno: WhatsApp los manda en orden, sin amontonarlos
    for (const note of pending) if (await send(note)) count += 1
    setSendingAll(false)
    if (count) toast({ title: `${count} recordatorios en camino por WhatsApp` })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !sendingAll && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        {confirmDialog}
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-2xl">
            <BellRing className="size-6" aria-hidden /> Recordar que pasen por su equipo
          </DialogTitle>
          <DialogDescription className="text-base">
            {data
              ? `Equipos listos o sin arreglo que llevan ${daysLabel(data.days).toLowerCase()} o más sin que pasen por ellos (desde el aviso o el último recordatorio).`
              : 'Equipos listos que nadie ha recogido.'}{' '}
            Nada se manda solo: tú decides a quién.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <LoadError
            error={error}
            onRetry={() => {
              setError('')
              load()
            }}
          />
        )}
        {!data && !error && (
          <p className="flex items-center gap-2 py-6 text-lg text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando…
          </p>
        )}
        {data && rows.length === 0 && (
          <p className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-lg text-muted-foreground">
            No hay a quién recordarle por ahora.
          </p>
        )}
        {rows.length > 0 && (
          <ul className="-mx-1 flex max-h-[60vh] flex-col gap-2 overflow-y-auto px-1">
            {rows.map((n) => (
              <ReminderRow
                key={n.id}
                note={n}
                state={sent[n.id]}
                disabled={sendingAll}
                onSend={() => void send(n)}
                onOpen={onClose}
              />
            ))}
          </ul>
        )}

        <DialogFooter className="gap-3">
          <Button variant="outline" size="lg" onClick={onClose} disabled={sendingAll}>
            Cerrar
          </Button>
          {pending.length > 1 && (
            <Button size="lg" disabled={sendingAll} onClick={() => void sendAll()}>
              <BellRing aria-hidden />
              {sendingAll ? 'Mandando…' : `Mandar a todos (${pending.length})`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReminderRow({
  note,
  state,
  disabled,
  onSend,
  onOpen
}: Readonly<{
  note: ReminderNote
  state: SendState | undefined
  disabled: boolean
  onSend: () => void
  onOpen: () => void
}>): ReactElement {
  const days = note.readySince ? daysSince(note.readySince) : null
  const ready = note.devices.every((d) => d.status === 'completed')
  return (
    <li className="flex items-center gap-4 rounded-xl border border-border px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-3">
          <Link
            to={`/notes/${note.id}`}
            onClick={onOpen}
            className="font-mono text-lg font-extrabold text-foreground underline underline-offset-4"
          >
            {note.ticketNumber}
          </Link>
          <span className="truncate text-lg font-semibold text-foreground">{note.clientName}</span>
          <span className="font-mono text-base whitespace-nowrap text-muted-foreground">
            {note.phone ? formatPhone(note.phone) : 'Sin teléfono'}
          </span>
        </p>
        <p className="truncate text-base text-foreground">
          {note.devices
            .map(
              (d) =>
                `${note.devices.length > 1 ? `${d.code} ` : ''}${d.label}${
                  d.status === 'unrepairable'
                    ? d.declined
                      ? ' (no quiso la reparación)'
                      : ' (no tuvo arreglo)'
                    : ''
                }`
            )
            .join(' · ')}
        </p>
        <p className="text-base text-muted-foreground">
          {days !== null &&
            `${ready ? 'Listo' : 'Esperando'} desde hace ${daysLabel(days).toLowerCase()}`}
          {note.reminders > 0 &&
            ` · ${note.reminders === 1 ? '1 recordatorio' : `${note.reminders} recordatorios`}${
              note.lastReminder ? ` (el último el ${formatDate(note.lastReminder)})` : ''
            }`}
        </p>
      </div>
      {state === 'sent' ? (
        <span className="flex items-center gap-1.5 text-base font-semibold text-foreground">
          <Check className="size-5" aria-hidden /> En camino
        </span>
      ) : note.phone ? (
        <Button
          variant="outline"
          size="lg"
          disabled={disabled || state === 'sending'}
          onClick={onSend}
        >
          <BellRing aria-hidden />
          {state === 'sending'
            ? 'Mandando…'
            : state === 'failed'
              ? 'Reintentar'
              : 'Mandar recordatorio'}
        </Button>
      ) : (
        <span className="text-base text-muted-foreground">Llámale</span>
      )}
    </li>
  )
}
