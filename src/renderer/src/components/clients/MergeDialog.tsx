import { useEffect, useState, type ReactElement } from 'react'
import { ClientOption } from '@/components/notes/ClientOption'
import { useClientSearch } from '@/components/notes/use-note-client'
import { InfoBar } from '@/components/common/InfoBar'
import { SuggestInput } from '@/components/common/SuggestInput'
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
import { api } from '@/lib/api'
import { formatPhone, joinEs } from '@/lib/format'
import { clientPhones, hasName, sameName } from '@/lib/note-client'
import { plural } from '@/lib/stats'
import type { Client } from '@/types'

type FullClient = Client & { noteCount: number }

/** La misma persona en dos fichas: todo pasa a esta y la otra desaparece. Antes enseña qué pasa. */
export function MergeDialog({
  client,
  onClose,
  onMerged
}: Readonly<{ client: FullClient; onClose: () => void; onMerged: () => void }>): ReactElement {
  // Casi siempre es otro que se llama igual: la lista ya sale con esos
  const [query, setQuery] = useState(hasName(client) ? client.name : '')
  const [otherId, setOtherId] = useState<string | null>(null)
  const [other, setOther] = useState<FullClient | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = query.trim()
  const matches = useClientSearch(!otherId && text.length >= 2 ? text : '')
  const options = matches.clients.filter((c) => c.id !== client.id)

  useEffect(() => {
    if (!otherId) return
    let current = true
    api<FullClient>(`/clients/${otherId}`)
      .then((c) => current && setOther(c))
      .catch((err) => {
        if (current) setError(err instanceof Error ? err.message : 'No se pudo cargar esa ficha')
      })
    return () => {
      current = false
    }
  }, [otherId])

  function change(value: string): void {
    setQuery(value)
    setOtherId(null)
    setOther(null)
    setError('')
  }

  async function merge(): Promise<void> {
    if (!other) return
    setBusy(true)
    setError('')
    try {
      await api(`/clients/${client.id}/merge`, {
        method: 'POST',
        body: JSON.stringify({ otherId: other.id })
      })
      toast({
        title: 'Quedó en una sola ficha',
        description: `${plural(other.noteCount, 'nota pasó', 'notas pasaron')} aquí.`
      })
      onMerged()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron juntar')
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Juntar con otra ficha</DialogTitle>
          <DialogDescription className="text-base">
            Para cuando la misma persona está dos veces. Se queda esta ficha:{' '}
            <strong className="font-semibold text-foreground">
              {client.name}, {formatPhone(client.phone)}
            </strong>
            .
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="merge-other">¿Cuál es la otra?</Label>
            <SuggestInput
              id="merge-other"
              autoFocus
              className="h-12 text-lg"
              placeholder="Nombre o teléfono"
              maxLength={120}
              value={query}
              onChange={change}
              options={options}
              optionKey={(c) => c.id}
              renderOption={(c) => <ClientOption client={c} query={text} />}
              onChoose={(c) => {
                setQuery(c.name)
                setOther(null)
                setError('')
                setOtherId(c.id)
              }}
              countNote={
                matches.total > matches.clients.length
                  ? `${matches.total} clientes con “${matches.query}”. Escribe también su teléfono.`
                  : undefined
              }
            />
            {!otherId && (
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {matches.error ||
                  (text.length >= 2 && !matches.searching && options.length === 0
                    ? 'No hay otra ficha con eso. Busca por su otro nombre o su teléfono.'
                    : 'Elígela de la lista.')}
              </p>
            )}
          </div>
          {other && <Preview keep={client} other={other} />}
          {error && <InfoBar tone="error">{error}</InfoBar>}
        </div>
        <DialogFooter className="gap-3">
          <Button variant="outline" size="lg" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button size="lg" disabled={!other || busy} onClick={() => void merge()}>
            {busy ? 'Juntando…' : 'Juntar las dos fichas'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Lo que va a pasar, antes de hacerlo */
function Preview({ keep, other }: Readonly<{ keep: FullClient; other: FullClient }>): ReactElement {
  const phones = clientPhones(other).map((p) => formatPhone(p.phone))
  const newName = hasName(other) && !sameName(other.name, keep.name)
  return (
    <InfoBar
      tone="warning"
      title="No se puede deshacer. Revisa que sea la misma persona."
      details={
        <ul className="flex list-disc flex-col gap-1 pl-5" data-merge-preview>
          <li>
            {other.noteCount === 0
              ? 'No tiene notas.'
              : `${plural(other.noteCount, 'nota pasa', 'notas pasan')} a esta ficha (queda con ${keep.noteCount + other.noteCount}).`}
          </li>
          {phones.length > 0 && (
            <li>
              {phones.length === 1 ? 'Se agrega su número: ' : 'Se agregan sus números: '}
              {joinEs(phones)}.
            </li>
          )}
          {newName && (
            <li>
              {hasName(keep)
                ? `También se encuentra buscando “${other.name}”.`
                : `La ficha se va a llamar ${other.name}.`}
            </li>
          )}
          <li>
            La otra ficha ({other.name}, {formatPhone(other.phone)}) desaparece.
          </li>
        </ul>
      }
    />
  )
}
