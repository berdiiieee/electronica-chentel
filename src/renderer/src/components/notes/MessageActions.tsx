import { useState, type ReactElement } from 'react'
import { Check, Flag, RotateCw, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { openWhatsAppWeb, type WhatsAppText } from '@/lib/whatsapp-web'
import type { WhatsAppMessage } from '@/types'
import { AskSentDialog } from './ManualMessage'

interface Outcome {
  sent: boolean
  status: string
  error: string | null
}

/** Lo que se puede hacer con un WhatsApp que no ha salido: reintentar, a mano o "Ya le avisé". */
export function MessageActions({
  noteId,
  message,
  dismissible = false,
  onChanged
}: Readonly<{
  noteId: string
  message: Pick<WhatsAppMessage, 'id' | 'status' | 'otherCountry'>
  /** Enseñar "Ya le avisé" */
  dismissible?: boolean
  onChanged: () => void
}>): ReactElement | null {
  const [busy, setBusy] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ text: WhatsAppText; copied: boolean } | null>(null)
  const url = `/service-notes/${noteId}/messages/${message.id}`

  async function run<T>(action: string, failTitle: string): Promise<T | null> {
    setBusy(action)
    try {
      return await api<T>(`${url}/${action}`, { method: 'POST' })
    } catch (err) {
      toast({
        title: failTitle,
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
      return null
    } finally {
      setBusy(null)
    }
  }

  async function sendAgain(action: 'retry' | 'switch-country'): Promise<void> {
    const r = await run<Outcome>(action, 'No se pudo reintentar')
    if (!r) return
    onChanged()
    if (r.sent) toast({ title: 'Mensaje enviado' })
    else if (r.status === 'pending')
      toast({ title: 'Aviso en camino', description: r.error ?? 'Se seguirá intentando solo.' })
    else
      toast({
        title: 'No se pudo enviar',
        description: `${r.error ?? 'WhatsApp no lo aceptó'}. Lo puedes mandar a mano.`,
        variant: 'destructive'
      })
  }

  async function byHand(): Promise<void> {
    const text = await run<WhatsAppText>('hold', 'No se pudo preparar el mensaje')
    if (!text) return
    const res = await openWhatsAppWeb(text)
    if (res.ok) setAsking({ text, copied: !!res.copied })
    else onChanged()
  }

  if (message.status === 'sent' && !asking) return null
  const failed = message.status === 'failed'
  return (
    <div className="flex flex-wrap items-center gap-2">
      {failed && message.otherCountry && (
        <Button
          variant="outline"
          disabled={!!busy}
          onClick={() => void sendAgain('switch-country')}
        >
          <Flag aria-hidden />
          {busy === 'switch-country'
            ? 'Mandando…'
            : `Cambiar a ${message.otherCountry === 'us' ? '+1' : '+52'}`}
        </Button>
      )}
      {failed && (
        <Button variant="outline" disabled={!!busy} onClick={() => void sendAgain('retry')}>
          <RotateCw aria-hidden /> {busy === 'retry' ? 'Reintentando…' : 'Reintentar'}
        </Button>
      )}
      <Button variant="outline" disabled={!!busy} onClick={() => void byHand()}>
        <Send aria-hidden /> Mandar a mano
      </Button>
      {failed && dismissible && (
        <Button
          variant="outline"
          disabled={!!busy}
          onClick={async () => {
            if (!(await run('dismiss', 'No se guardó'))) return
            onChanged()
            toast({ title: 'Anotado: ya se le avisó' })
          }}
        >
          <Check aria-hidden /> Ya le avisé
        </Button>
      )}
      {asking && (
        <AskSentDialog
          {...asking}
          onSent={async () => {
            if (!(await run('confirm-manual', 'No se guardó'))) return
            setAsking(null)
            onChanged()
            toast({ title: 'Quedó como enviado a mano' })
          }}
          onNotYet={() => {
            setAsking(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}
