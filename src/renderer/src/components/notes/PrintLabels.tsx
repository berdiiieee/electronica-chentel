import { useState, type ReactElement } from 'react'
import { FileDown, Minus, Plus, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

interface PrintLabelsProps {
  noteId: string
  /** Aparatos a imprimir (null = todos) */
  itemIds: string[] | null
  /** Cuántos aparatos son (para el texto del botón) */
  count: number
  /** Botón principal rojo y grande (pantalla de "Nota guardada") */
  primary?: boolean
  autoFocus?: boolean
  className?: string
  /** Se llama después de mandar a imprimir bien */
  onPrinted?: () => void
}

/**
 * "Imprimir etiqueta" para la DYMO, con número de copias y "Guardar como PDF".
 * Nunca imprime sola: siempre es este botón.
 */
export function PrintLabels({
  noteId,
  itemIds,
  count,
  primary,
  autoFocus,
  className,
  onPrinted
}: Readonly<PrintLabelsProps>): ReactElement {
  const [copies, setCopies] = useState(1)
  const [busy, setBusy] = useState(false)
  const total = count * copies

  async function print(): Promise<void> {
    setBusy(true)
    try {
      const res = await window.chentel.printDeviceLabels(noteId, itemIds, copies)
      if (res.ok) {
        toast({
          title:
            total === 1
              ? 'Etiqueta enviada a la impresora'
              : `${total} etiquetas enviadas a la impresora`
        })
        onPrinted?.()
      } else if (!res.cancelled) {
        toast({
          title: 'No se imprimió la etiqueta',
          description: res.error ?? 'Revisa que la impresora esté prendida y conectada.',
          variant: 'destructive'
        })
      }
    } finally {
      setBusy(false)
    }
  }

  async function savePdf(): Promise<void> {
    setBusy(true)
    try {
      const res = await window.chentel.saveDeviceLabelsPdf(noteId, itemIds, copies)
      if (res.ok) toast({ title: 'PDF guardado', description: res.path })
      else if (res.error)
        toast({ title: 'No se guardó el PDF', description: res.error, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const label = count === 1 ? 'Imprimir etiqueta' : `Imprimir ${count} etiquetas (una por aparato)`

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Button
        size="lg"
        variant={primary ? 'default' : 'outline'}
        className={cn(primary && 'h-16 text-xl')}
        disabled={busy}
        autoFocus={autoFocus}
        onClick={() => void print()}
      >
        <Printer className={cn(primary && 'size-6')} aria-hidden />
        {busy ? 'Imprimiendo…' : label}
      </Button>
      <div className="flex items-center justify-between gap-3 text-base">
        <div className="flex items-center gap-2" role="group" aria-label="Copias">
          <span className="text-muted-foreground">Copias{count > 1 ? ' de cada una' : ''}:</span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Menos copias"
            disabled={copies <= 1 || busy}
            onClick={() => setCopies((c) => Math.max(1, c - 1))}
          >
            <Minus aria-hidden />
          </Button>
          <span className="w-6 text-center text-lg font-bold" aria-live="polite">
            {copies}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Más copias"
            disabled={copies >= 5 || busy}
            onClick={() => setCopies((c) => Math.min(5, c + 1))}
          >
            <Plus aria-hidden />
          </Button>
        </div>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void savePdf()}>
          <FileDown aria-hidden /> Guardar como PDF
        </Button>
      </div>
    </div>
  )
}
