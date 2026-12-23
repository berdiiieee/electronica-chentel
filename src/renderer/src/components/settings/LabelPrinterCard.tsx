import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { Printer, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RadioCards, type RadioCardOption } from '@/components/common/RadioCards'
import { toast } from '@/hooks/use-toast'
import { SettingsCard } from './SettingsCard'
import { LabelLayoutEditor } from './LabelLayoutEditor'

const ASK = '__dialogo__'

type PrintMode = Awaited<ReturnType<typeof window.chentel.getLabelPrintMode>>
const MODES: RadioCardOption<PrintMode>[] = [
  {
    value: 'vertical',
    label: 'Forma 1 (recomendada)',
    hint: 'Etiqueta 30252 como la define DYMO, con el texto acostado (la que salió mejor).'
  },
  {
    value: 'controlador',
    label: 'Forma 2',
    hint: 'El tamaño de etiqueta que tenga elegido el controlador de DYMO.'
  },
  { value: 'horizontal', label: 'Forma 3', hint: 'La primera forma (en la DYMO salió en blanco).' }
]

/** Paso numerado, igual que en "Nueva nota" */
function Step({
  n,
  title,
  description,
  children
}: Readonly<{
  n: number
  title: string
  description?: string
  children: ReactNode
}>): ReactElement {
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-3 text-lg font-bold">
        <span className="flex size-7 items-center justify-center rounded-full bg-secondary text-base">
          {n}
        </span>
        {title}
      </h3>
      {description && <p className="text-base text-muted-foreground">{description}</p>}
      {children}
    </section>
  )
}

/**
 * Etiquetas de ESTA PC (la DYMO): impresora, forma de mandarla y cómo se acomoda.
 * Con una impresora elegida, "Imprimir etiqueta" va directo sin el diálogo del
 * sistema. Todo se guarda en esta PC, no se comparte con la otra.
 */
export function LabelPrinterCard(): ReactElement {
  const [printers, setPrinters] = useState<{ name: string; displayName: string }[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<PrintMode | null>(null)

  async function refresh(): Promise<void> {
    const [list, current, currentMode] = await Promise.all([
      window.chentel.listPrinters(),
      window.chentel.getLabelPrinter(),
      window.chentel.getLabelPrintMode()
    ])
    setPrinters(list)
    setSelected(current)
    setMode(currentMode)
  }

  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0)
    return () => clearTimeout(t)
  }, [])

  async function choose(name: string | null): Promise<void> {
    await window.chentel.setLabelPrinter(name)
    setSelected(name)
    toast({
      title: name
        ? `Las etiquetas se imprimirán en “${name}”`
        : 'Al imprimir se preguntará en qué impresora'
    })
  }

  async function chooseMode(value: PrintMode): Promise<void> {
    await window.chentel.setLabelPrintMode(value)
    setMode(value)
  }

  async function test(): Promise<void> {
    setBusy(true)
    try {
      const r = await window.chentel.printTestLabel()
      if (r.ok) toast({ title: 'Etiqueta de prueba enviada' })
      else if (!r.cancelled)
        toast({ title: 'No se imprimió', description: r.error, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const missing = selected && printers && !printers.some((p) => p.name === selected)
  const options: RadioCardOption<string>[] = [
    { value: ASK, label: 'Preguntar cada vez (diálogo del sistema)' },
    ...(printers ?? []).map((p) => ({ value: p.name, label: p.displayName, icon: Printer }))
  ]

  return (
    <SettingsCard
      title="Etiquetas (DYMO)"
      description="La impresora de etiquetas de esta computadora y cómo sale la etiqueta. Cada PC guarda lo suyo."
    >
      <div className="flex flex-col gap-5">
        <Step
          n={1}
          title="Impresora"
          description="Si eliges la DYMO aquí, el botón “Imprimir etiqueta” imprime directo, sin preguntar."
        >
          {printers === null ? (
            <p className="text-base text-muted-foreground">Buscando impresoras…</p>
          ) : (
            <>
              <RadioCards
                label="Impresora de etiquetas"
                options={options}
                value={selected ?? ASK}
                onChange={(v) => void choose(v === ASK ? null : v)}
              />
              {printers.length === 0 && (
                <p className="text-base text-muted-foreground">
                  No se encontró ninguna impresora. Conecta y prende la DYMO, y da “Buscar de
                  nuevo”.
                </p>
              )}
              {missing && (
                <p className="text-base font-semibold text-warning">
                  La impresora elegida (“{selected}”) no aparece: revisa que esté conectada y
                  prendida.
                </p>
              )}
            </>
          )}
          <div>
            <Button variant="outline" onClick={() => void refresh()}>
              <RotateCw aria-hidden /> Buscar de nuevo
            </Button>
          </div>
        </Step>

        <Step
          n={2}
          title="Forma de imprimir"
          description="Si la etiqueta sale en blanco, girada o muy chiquita, elige otra forma y da “Imprimir prueba”."
        >
          <RadioCards
            label="Forma de imprimir"
            options={MODES}
            value={mode}
            onChange={chooseMode}
          />
        </Step>

        <Step n={3} title="Acomodar la etiqueta">
          <LabelLayoutEditor />
        </Step>

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
          <Button disabled={busy} onClick={() => void test()}>
            <Printer aria-hidden /> {busy ? 'Imprimiendo…' : 'Imprimir prueba'}
          </Button>
          <p className="text-base text-muted-foreground">
            Sale la etiqueta de prueba con un marco en la orilla.
          </p>
        </div>
      </div>
    </SettingsCard>
  )
}
