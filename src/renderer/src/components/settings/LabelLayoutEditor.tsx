import { useEffect, useRef, useState, type ReactElement } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RadioCards } from '@/components/common/RadioCards'
import { Stepper } from '@/components/common/Stepper'
import { cn } from '@/lib/utils'

type View = Awaited<ReturnType<typeof window.chentel.getLabelSettings>>
type Settings = Omit<View, 'maxScale'>
type Side = keyof Settings['margins']
type Sample = 'test' | 'last-note'

const MARGIN = { min: 0, max: 10, step: 0.5 }
const SCALE = { min: 70, max: 130, step: 5 }
const DEFAULTS: Settings = {
  design: 'columnas',
  scale: 100,
  margins: { top: 1.5, right: 2, bottom: 1.5, left: 6.5 }
}
const SIDE_LABEL: Record<Side, string> = {
  top: 'Arriba',
  bottom: 'Abajo',
  left: 'Izquierda',
  right: 'Derecha'
}

/**
 * Acomodar la etiqueta: vista previa grande (la misma página que se imprime), los
 * cuatro márgenes alrededor de ella, el diseño y el tamaño de letra. Todo se
 * guarda en esta PC al momento.
 */
export function LabelLayoutEditor(): ReactElement {
  const [view, setView] = useState<View | null>(null)
  const [sample, setSample] = useState<Sample>('test')
  const [preview, setPreview] = useState<string | null>(null)
  const [drawing, setDrawing] = useState(false)
  const drawId = useRef(0)

  useEffect(() => {
    void window.chentel.getLabelSettings().then(setView)
  }, [])

  // La vista previa se vuelve a dibujar cuando cambia algo
  useEffect(() => {
    if (!view) return
    const id = ++drawId.current
    const t = setTimeout(() => {
      setDrawing(true)
      void window.chentel.labelPreview(sample).then((img) => {
        if (id !== drawId.current) return
        setPreview(img)
        setDrawing(false)
      })
    }, 0)
    return () => clearTimeout(t)
  }, [view, sample])

  async function save(next: Settings): Promise<void> {
    setView(await window.chentel.setLabelSettings(next))
  }

  function stepMargin(side: Side, dir: -1 | 1): void {
    if (!view) return
    const value = Math.min(MARGIN.max, Math.max(MARGIN.min, view.margins[side] + dir * MARGIN.step))
    void save({ ...view, margins: { ...view.margins, [side]: value } })
  }

  function margin(side: Side): ReactElement {
    const value = view?.margins[side] ?? null
    return (
      <div className="flex flex-col items-center gap-1">
        <span className="text-sm font-semibold text-muted-foreground">{SIDE_LABEL[side]}</span>
        <Stepper
          label={`margen ${SIDE_LABEL[side].toLowerCase()}`}
          value={value}
          text={value === null ? undefined : `${value.toFixed(1)} mm`}
          canDown={value !== null && value > MARGIN.min}
          canUp={value !== null && value < MARGIN.max}
          onStep={(d) => stepMargin(side, d)}
        />
      </div>
    )
  }

  const scale = view ? Math.min(view.scale, view.maxScale) : null
  const isDefault =
    !!view &&
    view.design === DEFAULTS.design &&
    view.scale === DEFAULTS.scale &&
    (Object.keys(DEFAULTS.margins) as Side[]).every((s) => view.margins[s] === DEFAULTS.margins[s])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RadioCards
          label="Ver la vista previa con"
          columns={2}
          value={sample}
          onChange={setSample}
          options={[
            { value: 'test', label: 'Etiqueta de prueba', hint: 'Con marco en la orilla' },
            { value: 'last-note', label: 'La última nota', hint: 'Como sale una de verdad' }
          ]}
        />
      </div>

      {/* Vista previa con los márgenes alrededor, en el lado que corresponde */}
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 rounded-xl bg-secondary px-4 py-5">
        <div />
        <div className="justify-self-center">{margin('top')}</div>
        <div />
        {margin('left')}
        <div
          className={cn(
            'relative mx-auto aspect-[3.5/1.125] w-full max-w-[36rem] overflow-hidden rounded-md bg-white shadow-md ring-1 ring-black/10 transition-opacity',
            drawing && 'opacity-60'
          )}
        >
          {preview && (
            <img
              src={preview}
              alt={
                sample === 'test'
                  ? 'Vista previa de la etiqueta de prueba'
                  : 'Vista previa de la etiqueta de la última nota'
              }
              className="block size-full"
            />
          )}
        </div>
        {margin('right')}
        <div />
        <div className="justify-self-center">{margin('bottom')}</div>
        <div />
      </div>
      <p className="text-base text-muted-foreground">
        Da “Imprimir prueba”: debe verse el marco completo. Si un lado sale cortado, sube el margen
        de ese lado. Así como se ve aquí sale en la DYMO.
      </p>

      <div className="flex flex-col gap-2">
        <p className="text-base font-semibold">Diseño</p>
        <RadioCards
          label="Diseño de la etiqueta"
          columns={2}
          value={view?.design ?? null}
          onChange={(design) => view && void save({ ...view, design })}
          options={[
            {
              value: 'columnas',
              label: 'En dos columnas (como antes)',
              hint: 'ID y teléfono a la izquierda; nombre, aparato y falla a la derecha.'
            },
            {
              value: 'renglones',
              label: 'En renglones',
              hint: 'ID y teléfono arriba; abajo un renglón para cada dato, más grandes.'
            }
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="text-base font-semibold">Tamaño de letra</p>
        <Stepper
          label="tamaño de letra"
          value={scale}
          text={scale === null ? undefined : `${scale} %`}
          canDown={scale !== null && scale > SCALE.min}
          canUp={!!view && scale !== null && scale < Math.min(SCALE.max, view.maxScale)}
          onStep={(d) =>
            view &&
            scale !== null &&
            void save({
              ...view,
              scale: Math.min(SCALE.max, Math.max(SCALE.min, scale + d * SCALE.step))
            })
          }
        />
        {view && scale !== null && scale >= view.maxScale && (
          <p className="text-base text-muted-foreground">
            Es lo más grande que cabe con estos márgenes.
          </p>
        )}
      </div>

      <div>
        <Button
          variant="ghost"
          disabled={!view || isDefault}
          onClick={() => view && void save(DEFAULTS)}
        >
          <RotateCcw aria-hidden /> Volver a como venía
        </Button>
      </div>
    </div>
  )
}
