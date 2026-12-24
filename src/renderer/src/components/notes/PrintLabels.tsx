import { useEffect, useState, type ReactElement } from 'react'
import { FileDown, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Stepper } from '@/components/common/Stepper'
import { toast } from '@/hooks/use-toast'
import { withActivity } from '@/lib/activity'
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
 * "Imprimir etiqueta" para la DYMO, con la vista previa (exactamente lo que sale),
 * número de copias y "Guardar como PDF". Nunca imprime sola: siempre es este botón.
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
  const [previews, setPreviews] = useState<string[] | null>(null)
  const total = count * copies
  const idsKey = itemIds?.join(',') ?? ''

  useEffect(() => {
    let cancelled = false
    void window.chentel
      .deviceLabelsPreview(noteId, idsKey ? idsKey.split(',') : null)
      .then((imgs) => !cancelled && setPreviews(imgs))
    return () => {
      cancelled = true
    }
  }, [noteId, idsKey])

  async function print(): Promise<void> {
    setBusy(true)
    try {
      const res = await withActivity('Imprimiendo…', () =>
        window.chentel.printDeviceLabels(noteId, itemIds, copies)
      )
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
      const res = await withActivity('Guardando el PDF…', () =>
        window.chentel.saveDeviceLabelsPdf(noteId, itemIds, copies)
      )
      if (res.ok) toast({ title: 'PDF guardado', description: res.path })
      else if (res.error)
        toast({ title: 'No se guardó el PDF', description: res.error, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const label = count === 1 ? 'Imprimir etiqueta' : `Imprimir ${count} etiquetas (una por aparato)`

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <LabelPreviews previews={previews} count={count} />
      <Button
        size="lg"
        data-main-key={primary ? 'print' : undefined}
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
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Copias{count > 1 ? ' de cada una' : ''}:</span>
          <Stepper
            size="sm"
            label="copias"
            value={copies}
            disabled={busy}
            canDown={copies > 1}
            canUp={copies < 5}
            onStep={(d) => setCopies((c) => Math.min(5, Math.max(1, c + d)))}
          />
        </div>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void savePdf()}>
          <FileDown aria-hidden /> Guardar como PDF
        </Button>
      </div>
    </div>
  )
}

/** Cómo va a salir cada etiqueta (las mismas imágenes que la DYMO recibe) */
function LabelPreviews({
  previews,
  count
}: Readonly<{ previews: string[] | null; count: number }>): ReactElement {
  const shown = Math.min(count, 4)
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-left text-sm font-semibold text-muted-foreground">
        {count === 1 ? 'Así va a salir:' : 'Así van a salir:'}
      </p>
      <div className={cn('grid gap-2', shown > 1 && 'grid-cols-2')}>
        {Array.from({ length: shown }, (_, i) => (
          <div
            key={i}
            className="aspect-[3.5/1.125] w-full overflow-hidden rounded-md bg-white shadow-sm ring-1 ring-black/10"
          >
            {previews?.[i] && (
              <img
                src={previews[i]}
                alt={`Vista previa de la etiqueta ${i + 1}`}
                className="block size-full"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
