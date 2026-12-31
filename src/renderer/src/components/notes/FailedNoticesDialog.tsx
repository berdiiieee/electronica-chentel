import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, MessageCircleWarning } from 'lucide-react'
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
import { api } from '@/lib/api'
import { formatDate, formatPhone } from '@/lib/format'
import { NOTICE_NAME } from '@/lib/messages'
import type { FailedNotice } from '@/types'
import { MessageActions } from './MessageActions'

/** Los avisos de WhatsApp que no le llegaron al cliente, con lo que se puede hacer en cada uno. */
export function FailedNoticesDialog({ onClose }: Readonly<{ onClose: () => void }>): ReactElement {
  const [rows, setRows] = useState<FailedNotice[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback((): void => {
    api<FailedNotice[]>('/service-notes/failed-notices')
      .then((r) => {
        setRows(r)
        setError('')
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'No se pudo cargar la lista'))
  }, [])
  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-2xl">
            <MessageCircleWarning className="size-6" aria-hidden /> Avisos que no salieron
          </DialogTitle>
          <DialogDescription className="text-base">
            A estos clientes no les llegó el WhatsApp. Reintenta, mándalo a mano o llámales.
          </DialogDescription>
        </DialogHeader>
        {error && <LoadError error={error} onRetry={load} />}
        {!rows && !error && (
          <p className="flex items-center gap-2 py-6 text-lg text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando…
          </p>
        )}
        {rows?.length === 0 && (
          <p className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-lg text-muted-foreground">
            Todos los avisos salieron.
          </p>
        )}
        {rows && rows.length > 0 && (
          <ul className="-mx-1 flex max-h-[60vh] flex-col gap-2 overflow-y-auto px-1">
            {rows.map((m) => (
              <li
                key={m.id}
                className="flex flex-col gap-2 rounded-xl border border-border px-4 py-3"
              >
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <Link
                    to={`/notes/${m.noteId}`}
                    onClick={onClose}
                    className="font-mono text-lg font-extrabold text-foreground underline underline-offset-4"
                  >
                    {m.ticketNumber}
                  </Link>
                  <span className="text-lg font-semibold text-foreground">{m.clientName}</span>
                  <span className="font-mono text-base whitespace-nowrap text-muted-foreground">
                    {m.phone ? formatPhone(m.phone) : 'Sin teléfono'}
                  </span>
                </p>
                <p className="text-base text-foreground">
                  {m.devices.join(' · ')}
                  <span className="text-muted-foreground">
                    {' '}
                    · Aviso {(m.kind && NOTICE_NAME[m.kind]) || ''} del {formatDate(m.createdAt)}
                  </span>
                </p>
                {m.error && <p className="text-base text-destructive">{m.error}</p>}
                <MessageActions
                  noteId={m.noteId}
                  message={{ id: m.id, status: 'failed', otherCountry: m.otherCountry }}
                  dismissible
                  onChanged={load}
                />
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
