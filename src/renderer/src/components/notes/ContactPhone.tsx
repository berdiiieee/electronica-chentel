import { useState, type ReactElement } from 'react'
import { MessageCircle, Pencil } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { api, isCancelledPin } from '@/lib/api'
import { formatPhone } from '@/lib/format'
import {
  chooseClient,
  EMPTY_CLIENT,
  phoneComplete,
  phoneOwner,
  type ClientRecord
} from '@/lib/note-client'
import { toast } from '@/hooks/use-toast'
import type { ServiceNote } from '@/types'
import { OtherOwner, PhoneField } from './ClientFields'
import { useNoteClient } from './use-note-client'

/** Número al que se avisa en esta nota, con "Cambiar" (uno de los del cliente u otro nuevo). */
export function ContactPhone({
  note,
  onSaved
}: Readonly<{ note: ServiceNote; onSaved: (n: ServiceNote) => void }>): ReactElement {
  const client = note.client
  const [open, setOpen] = useState(false)
  const several = (client?.phones?.length ?? 0) > 0
  const phone = note.contactPhone || client?.phone

  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-xl text-foreground">{formatPhone(phone)}</p>
      {several && (
        <span className="flex items-center gap-1 text-sm text-muted-foreground">
          <MessageCircle className="size-4" aria-hidden /> aquí se avisa
        </span>
      )}
      {client && (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <Pencil aria-hidden /> {phone ? 'Cambiar número' : 'Agregar número'}
        </Button>
      )}
      {client && open && (
        <ChangeDialog
          note={note}
          client={client}
          onClose={() => setOpen(false)}
          onSaved={onSaved}
        />
      )}
    </div>
  )
}

function ChangeDialog({
  note,
  client,
  onClose,
  onSaved
}: Readonly<{
  note: ServiceNote
  client: ClientRecord
  onClose: () => void
  onSaved: (n: ServiceNote) => void
}>): ReactElement {
  const form = useNoteClient({
    ...chooseClient(EMPTY_CLIENT, client),
    phone: note.contactPhone || client.phone || '',
    isUS: (note.contactCountry ?? client.phoneCountry) === 'us'
  })
  const { state } = form
  const owner = phoneOwner(state)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = phoneComplete(state) && !busy

  async function save(): Promise<void> {
    if (!ready) return
    setBusy(true)
    setError('')
    try {
      const updated = await api<ServiceNote>(`/service-notes/${note.id}/contact`, {
        method: 'PUT',
        body: JSON.stringify({
          contactPhone: state.phone,
          contactCountry: state.isUS ? 'us' : 'mx',
          contactShared: !!owner
        })
      })
      onSaved(updated)
      onClose()
      toast({ title: `Los avisos de esta nota van al ${formatPhone(state.phone)}` })
    } catch (err) {
      if (!isCancelledPin(err)) setError(err instanceof Error ? err.message : 'No se guardó')
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-xl">¿A qué número se le avisa?</DialogTitle>
          <DialogDescription className="text-base">
            Los mensajes de WhatsApp de esta nota (listo, entregado) van a este número.
          </DialogDescription>
        </DialogHeader>
        <PhoneField form={form} autoFocus onEnter={() => void save()} />
        {owner && <OtherOwner state={state} owner={owner} />}
        {error && <InfoBar tone="error">{error}</InfoBar>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={!ready}>
            {busy ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
