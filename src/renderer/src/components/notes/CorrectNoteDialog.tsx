import { useRef, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { InfoBar } from '@/components/common/InfoBar'
import { MissingFields } from '@/components/common/MissingFields'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
import { api, ApiError } from '@/lib/api'
import { focusChoice } from '@/lib/focus'
import {
  chooseClient,
  clientPayload,
  EMPTY_CLIENT,
  missingClient,
  phoneChecked,
  type ClientRecord,
  type NoteClient
} from '@/lib/note-client'
import { undoTrash } from '@/lib/undo'
import type { ServiceNote, Technician } from '@/types'
import { ClientFields } from './ClientFields'
import { useNoteClient } from './use-note-client'

const RECEIVED = 'correct-received'

/** Como está ahora la nota */
function startOf(note: ServiceNote, client: ClientRecord): NoteClient {
  const phone = note.contactPhone || client.phone || ''
  const country = note.contactPhone ? note.contactCountry : client.phoneCountry
  return {
    ...chooseClient(EMPTY_CLIENT, client),
    name: note.clientName ?? client.name,
    phone,
    isUS: country === 'us',
    noPhone: !phone
  }
}

/** La nota se hizo con el cliente equivocado, o se marcó mal quién recibió. Solo cambia esta nota. */
export function CorrectNoteDialog({
  note,
  client,
  technicians,
  onClose,
  onSaved
}: Readonly<{
  note: ServiceNote
  client: ClientRecord
  technicians: Technician[]
  onClose: () => void
  onSaved: (n: ServiceNote) => void
}>): ReactElement {
  const form = useNoteClient(startOf(note, client))
  const { state, set } = form
  const [receivedById, setReceivedById] = useState(note.receivedById)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)
  const missing = missingClient(state)

  async function save(): Promise<void> {
    setBusy(true)
    setError('')
    try {
      const res = await api<{ note: ServiceNote; leftEmpty: { id: string; name: string } | null }>(
        `/service-notes/${note.id}/correct`,
        {
          method: 'PUT',
          body: JSON.stringify({ ...clientPayload(state), receivedById: receivedById ?? undefined })
        }
      )
      onSaved(res.note)
      onClose()
      const { leftEmpty } = res
      toast({
        title: `${note.ticketNumber} quedó corregida`,
        description: leftEmpty ? `La ficha de ${leftEmpty.name} se quedó sin notas.` : undefined,
        action: leftEmpty
          ? {
              label: 'Mandar esa ficha a la Papelera',
              onClick: () =>
                void api(`/clients/${leftEmpty.id}`, { method: 'DELETE' })
                  .then(() =>
                    toast({
                      title: `${leftEmpty.name} se mandó a la Papelera`,
                      action: undoTrash('client', leftEmpty.id, leftEmpty.name)
                    })
                  )
                  .catch((err) =>
                    toast({
                      title: 'No se pudo borrar',
                      description: err instanceof Error ? err.message : undefined,
                      variant: 'destructive'
                    })
                  )
            }
          : undefined
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se guardó')
      setBusy(false)
      // El teléfono es de otro y aquí no se alcanzó a avisar: sale el aviso para decidir
      const id =
        err instanceof ApiError && (err.data as { client?: { id: string } } | null)?.client?.id
      const owner = id && (await api<ClientRecord>(`/clients/${id}`).catch(() => null))
      if (owner) set((s) => phoneChecked(s, s.phone, owner))
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Corregir {note.ticketNumber}</DialogTitle>
          <DialogDescription className="text-base">
            Solo cambia esta nota. Si su nombre está mal escrito,{' '}
            <Link
              to={`/clients/${client.id}`}
              className="font-semibold text-foreground underline underline-offset-4"
            >
              corrígelo en su ficha
            </Link>{' '}
            y cambia en todas.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <ClientFields
            form={form}
            nameRef={nameRef}
            phoneRef={phoneRef}
            correcting
            onDone={() => {
              if (technicians.length > 0) focusChoice(RECEIVED)
              else saveRef.current?.focus()
            }}
          />
          {technicians.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label>¿Quién recibió?</Label>
              <ChoiceChips
                id={RECEIVED}
                label="Técnico que recibió"
                options={technicians.map((t) => ({ value: t.id, label: t.name }))}
                value={receivedById}
                onChange={setReceivedById}
              />
            </div>
          )}
          {error && <InfoBar tone="error">{error}</InfoBar>}
        </div>
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={missing ? [missing] : []} />
          <div className="flex gap-3 sm:ml-auto">
            <Button variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button
              ref={saveRef}
              size="lg"
              disabled={busy || !!missing}
              onClick={() => void save()}
            >
              {busy ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
