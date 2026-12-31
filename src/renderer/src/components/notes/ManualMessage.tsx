import { useEffect, useState, type ReactElement } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { LoadError } from '@/components/common/LoadError'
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
import { api } from '@/lib/api'
import { formatPhone } from '@/lib/format'
import { openWhatsAppWeb, type WhatsAppText } from '@/lib/whatsapp-web'
import { cn } from '@/lib/utils'
import type { ServiceNote } from '@/types'
import { TEXTAREA_CLASS } from './styles'

/**
 * Mandar un WhatsApp a mano: el programa abre WhatsApp Web con el número y el mensaje puestos, la
 * persona le da "Enviar" ahí y aquí dice si ya lo mandó.
 */

/** "¿Ya lo mandaste?": lo que se contesta al regresar de WhatsApp Web */
export function AskSentDialog({
  text,
  copied,
  onSent,
  onNotYet
}: Readonly<{
  text: WhatsAppText
  copied: boolean
  onSent: () => Promise<void>
  onNotYet: () => void
}>): ReactElement {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onNotYet()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">¿Ya lo mandaste?</DialogTitle>
          <DialogDescription className="text-base">
            Se abrió WhatsApp Web con el mensaje para el {formatPhone(text.to)}.{' '}
            {copied
              ? 'Es largo y se copió: pégalo con Ctrl+V y dale Enviar.'
              : 'Dale Enviar ahí y regresa.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-3 sm:justify-between">
          <Button
            variant="ghost"
            size="lg"
            disabled={busy}
            onClick={() => void openWhatsAppWeb(text)}
          >
            <ExternalLink aria-hidden /> Abrir otra vez
          </Button>
          <div className="flex gap-3">
            <Button variant="outline" size="lg" disabled={busy} onClick={onNotYet}>
              Todavía no
            </Button>
            <Button
              size="lg"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await onSent()
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Guardando…' : 'Sí, ya lo mandé'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface ManualTexts {
  to: string
  phoneCountry: 'mx' | 'us'
  texts: { kind: string; label: string; message: string }[]
}

/** "Mandar WhatsApp a mano…": se elige el mensaje (o en blanco) y se puede corregir antes. */
export function ManualMessageDialog({
  noteId,
  onClose,
  onSent
}: Readonly<{
  noteId: string
  onClose: () => void
  onSent: (note: ServiceNote) => void
}>): ReactElement {
  const [data, setData] = useState<ManualTexts | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  const [kind, setKind] = useState('other')
  const [message, setMessage] = useState('')
  const [opened, setOpened] = useState<{ copied: boolean } | null>(null)

  useEffect(() => {
    let current = true
    api<ManualTexts>(`/service-notes/${noteId}/manual-texts`)
      .then((d) => {
        if (!current) return
        setData(d)
        setKind(d.texts[0]?.kind ?? 'other')
        setMessage(d.texts[0]?.message ?? '')
      })
      .catch((err) => {
        if (current) setError(err instanceof Error ? err.message : 'No se pudo cargar el mensaje')
      })
    return () => {
      current = false
    }
  }, [noteId, tries])

  const text = data && { to: data.to, phoneCountry: data.phoneCountry, message: message.trim() }

  async function save(): Promise<void> {
    try {
      const note = await api<ServiceNote>(`/service-notes/${noteId}/messages/manual`, {
        method: 'POST',
        body: JSON.stringify({ kind, message: message.trim() })
      })
      toast({ title: 'Quedó como enviado a mano' })
      onSent(note)
    } catch (err) {
      toast({
        title: 'No se guardó',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    }
  }

  if (text && opened)
    return (
      <AskSentDialog
        text={text}
        copied={opened.copied}
        onSent={save}
        // Regresa al mensaje: no se pierde lo que se escribió
        onNotYet={() => setOpened(null)}
      />
    )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Mandar WhatsApp a mano</DialogTitle>
          <DialogDescription className="text-base">
            {data
              ? `Se abre WhatsApp Web con este mensaje para el ${formatPhone(data.to)}${data.phoneCountry === 'us' ? ' (+1)' : ''}.`
              : 'Se abre WhatsApp Web con el mensaje puesto.'}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <LoadError
            error={error}
            onRetry={() => {
              setError('')
              setTries((n) => n + 1)
            }}
          />
        )}
        {!data && !error && (
          <p className="flex items-center gap-2 py-6 text-lg text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando…
          </p>
        )}
        {data && (
          <div className="flex flex-col gap-4">
            <ChoiceChips
              label="Qué mensaje"
              options={[
                ...data.texts.map((t) => ({ value: t.kind, label: t.label })),
                { value: 'other', label: 'En blanco' }
              ]}
              value={kind}
              onChange={(k) => {
                setKind(k)
                setMessage(data.texts.find((t) => t.kind === k)?.message ?? '')
              }}
            />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="manual-text">Mensaje (lo puedes cambiar)</Label>
              <textarea
                id="manual-text"
                autoFocus
                className={cn(TEXTAREA_CLASS, 'h-64')}
                maxLength={4000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
          </div>
        )}
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={data && !message.trim() ? ['escribir el mensaje'] : []} />
          <div className="flex gap-3 sm:ml-auto">
            <Button variant="outline" size="lg" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              size="lg"
              disabled={!text?.message}
              onClick={async () => {
                if (!text) return
                const res = await openWhatsAppWeb(text)
                if (res.ok) setOpened({ copied: !!res.copied })
              }}
            >
              <ExternalLink aria-hidden /> Abrir WhatsApp Web
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
