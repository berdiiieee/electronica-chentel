import { useState, type ReactElement } from 'react'
import { FileDown, Loader2, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** El código de recuperación en grande, con botones para imprimir la etiqueta o guardarla en PDF. */
export function RecoveryLabel({
  code,
  businessName
}: Readonly<{ code: string | null; businessName: string }>): ReactElement {
  const [note, setNote] = useState<string | null>(null)

  async function print(): Promise<void> {
    if (!code) return
    setNote(null)
    const r = await window.chentel.printRecovery(code, businessName)
    if (r.ok) setNote('Se mandó a imprimir. Revisa que la etiqueta se lea bien.')
    else if (r.error) setNote(`No se pudo imprimir: ${r.error}`)
  }

  async function savePdf(): Promise<void> {
    if (!code) return
    const r = await window.chentel.saveRecoveryPdf(code, businessName)
    if (r.ok) setNote(`Guardado en ${r.path}. Imprímelo y bórralo de la computadora.`)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border-2 border-dashed border-input bg-card px-6 py-6 text-center">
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
        <Button size="lg" onClick={() => void print()} disabled={!code}>
          <Printer aria-hidden /> Imprimir etiqueta
        </Button>
        <Button size="lg" variant="outline" onClick={() => void savePdf()} disabled={!code}>
          <FileDown aria-hidden /> Guardar como PDF
        </Button>
      </div>
      {note && <p className="text-base text-muted-foreground">{note}</p>}
    </div>
  )
}
