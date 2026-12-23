import { useState, type ReactElement } from 'react'
import { FileDown, Loader2, Printer } from 'lucide-react'
import { InfoBar, type InfoBarTone } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import { withActivity } from '@/lib/activity'

/** El código de recuperación en grande, con botones para imprimir la etiqueta o guardarla en PDF. */
export function RecoveryLabel({
  code,
  businessName
}: Readonly<{ code: string | null; businessName: string }>): ReactElement {
  const [note, setNote] = useState<{ tone: InfoBarTone; text: string } | null>(null)
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null)

  async function print(code: string): Promise<void> {
    setNote(null)
    setBusy('print')
    const r = await withActivity('Imprimiendo…', () =>
      window.chentel.printRecovery(code, businessName)
    )
    setBusy(null)
    if (r.ok)
      setNote({
        tone: 'success',
        text: 'Se mandó a imprimir. Revisa que la etiqueta se lea bien.'
      })
    else if (r.error) setNote({ tone: 'error', text: `No se pudo imprimir: ${r.error}` })
  }

  async function savePdf(code: string): Promise<void> {
    setNote(null)
    setBusy('pdf')
    const r = await withActivity('Guardando el PDF…', () =>
      window.chentel.saveRecoveryPdf(code, businessName)
    )
    setBusy(null)
    if (r.ok)
      setNote({
        tone: 'success',
        text: `Guardado en ${r.path}. Imprímelo y bórralo de la computadora.`
      })
    else if (r.error) setNote({ tone: 'error', text: `No se guardó el PDF: ${r.error}` })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg border border-border bg-muted px-6 py-6 text-center">
        {code ? (
          <p
            className="font-mono text-4xl leading-snug font-bold tracking-widest"
            aria-label="Código de recuperación"
          >
            {code.split('-').slice(0, 2).join('-')}
            <br />
            {code.split('-').slice(2).join('-')}
          </p>
        ) : (
          <Loader2 className="mx-auto size-8 animate-spin text-primary" aria-hidden />
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          size="lg"
          onClick={() => code && void print(code)}
          disabled={!code || busy !== null}
        >
          {busy === 'print' ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Printer aria-hidden />
          )}
          {busy === 'print' ? 'Imprimiendo…' : 'Imprimir etiqueta'}
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          onClick={() => code && void savePdf(code)}
          disabled={!code || busy !== null}
        >
          {busy === 'pdf' ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <FileDown aria-hidden />
          )}
          {busy === 'pdf' ? 'Guardando…' : 'Guardar como PDF'}
        </Button>
      </div>
      {note && <InfoBar tone={note.tone}>{note.text}</InfoBar>}
    </div>
  )
}
