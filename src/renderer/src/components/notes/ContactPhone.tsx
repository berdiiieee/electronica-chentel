import { useState, type ReactElement } from 'react'
import { MessageCircle, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { PhoneChooser } from '@/components/common/ClientPicker'
import type { ContactChoice } from '@/components/common/client-choice'
import { api, isCancelledPin } from '@/lib/api'
import { formatPhone, onlyDigits } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import type { ServiceNote } from '@/types'

/** Número al que se avisa en esta nota, con "Cambiar" (uno de los del cliente u otro nuevo). */
export function ContactPhone({
  note,
  onSaved
}: Readonly<{ note: ServiceNote; onSaved: (n: ServiceNote) => void }>): ReactElement {
  const client = note.client
  const phone = note.contactPhone || client?.phone || null
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState<ContactChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const several = (client?.phones?.length ?? 0) > 0

  function start(): void {
    setChoice({ phone: phone ?? '', isUS: note.contactCountry === 'us', isNew: false })
    setError('')
    setOpen(true)
  }

  async function save(): Promise<void> {
    if (!choice) return
    setBusy(true)
    setError('')
    try {
      const updated = await api<ServiceNote>(`/service-notes/${note.id}/contact`, {
        method: 'PUT',
        body: JSON.stringify({
          contactPhone: onlyDigits(choice.phone),
          contactCountry: choice.isUS ? 'us' : 'mx'
        })
      })
      onSaved(updated)
      setOpen(false)
      toast({ title: `Los avisos de esta nota van al ${formatPhone(choice.phone)}` })
    } catch (err) {
      if (!isCancelledPin(err)) setError(err instanceof Error ? err.message : 'No se guardó')
    } finally {
      setBusy(false)
    }
  }

  const ready = !!choice && onlyDigits(choice.phone).length === 10 && !choice.takenBy && !busy

  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-xl text-foreground">{formatPhone(phone)}</p>
      {several && (
        <span className="flex items-center gap-1 text-sm text-muted-foreground">
          <MessageCircle className="size-4" aria-hidden /> aquí se avisa
        </span>
      )}
      {client && (
        <Button variant="ghost" size="sm" onClick={start}>
          <Pencil aria-hidden /> Cambiar número
        </Button>
      )}

      <Dialog open={open} onOpenChange={(o) => !o && !busy && setOpen(false)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-xl">¿A qué número se le avisa?</DialogTitle>
            <DialogDescription className="text-base">
              Los mensajes de WhatsApp de esta nota (listo, entregado) van a este número.
            </DialogDescription>
          </DialogHeader>
          {client && choice && (
            <PhoneChooser
              client={{ ...client, phone: client.phone ?? null }}
              value={choice}
              onChange={setChoice}
            />
          )}
          {error && (
            <p role="alert" className="text-base font-semibold text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button onClick={() => void save()} disabled={!ready}>
              {busy ? 'Guardando…' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
