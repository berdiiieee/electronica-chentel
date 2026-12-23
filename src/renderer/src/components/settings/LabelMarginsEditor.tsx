import { useEffect, useState, type ReactElement } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Margins = { left: number; right: number }
const STEP = 0.5
const MIN = 0
const MAX = 15

/**
 * Márgenes de la etiqueta (mm) con vista previa. La DYMO no imprime una franja en
 * la orilla: la etiqueta de prueba trae un marco; si un lado del marco no sale, se
 * sube el margen de ese lado.
 */
export function LabelMarginsEditor(): ReactElement {
  const [margins, setMargins] = useState<Margins | null>(null)
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => {
    void window.chentel.getLabelMargins().then(setMargins)
  }, [])

  // La vista previa se vuelve a dibujar cuando cambian los márgenes
  useEffect(() => {
    if (!margins) return
    let cancelled = false
    void window.chentel.labelPreview(margins).then((img) => {
      if (!cancelled) setPreview(img)
    })
    return () => {
      cancelled = true
    }
  }, [margins])

  async function change(side: keyof Margins, delta: number): Promise<void> {
    if (!margins) return
    const value = Math.min(MAX, Math.max(MIN, margins[side] + delta))
    setMargins(await window.chentel.setLabelMargins({ ...margins, [side]: value }))
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-base font-semibold">Así sale la etiqueta</p>
      <div className="flex flex-wrap items-center gap-6">
        <div className="w-[21rem] max-w-full overflow-hidden rounded-md border border-border bg-white shadow-sm">
          {preview ? (
            <img
              src={preview}
              alt="Vista previa de la etiqueta de prueba"
              className="block w-full"
            />
          ) : (
            <div className="aspect-[3.5/1.125] w-full" />
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Stepper
            label="Izquierdo"
            value={margins?.left ?? null}
            onStep={(d) => void change('left', d)}
          />
          <Stepper
            label="Derecho"
            value={margins?.right ?? null}
            onStep={(d) => void change('right', d)}
          />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Da “Imprimir prueba”: debe verse el marco completo. Si un lado sale cortado, sube el margen
        de ese lado. El tamaño de las letras se acomoda solo.
      </p>
    </div>
  )
}

function Stepper({
  label,
  value,
  onStep
}: Readonly<{
  label: string
  value: number | null
  onStep: (delta: number) => void
}>): ReactElement {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 text-base font-semibold">{label}</span>
      <Button
        variant="outline"
        size="icon"
        aria-label={`Menos margen ${label.toLowerCase()}`}
        disabled={value === null || value <= MIN}
        onClick={() => onStep(-STEP)}
      >
        <Minus aria-hidden />
      </Button>
      <span className="w-20 text-center font-mono text-lg">
        {value === null ? '…' : `${value.toFixed(1)} mm`}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={`Más margen ${label.toLowerCase()}`}
        disabled={value === null || value >= MAX}
        onClick={() => onStep(STEP)}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  )
}
