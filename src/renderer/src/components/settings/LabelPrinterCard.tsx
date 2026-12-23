import { useEffect, useState, type ReactElement } from 'react'
import { Printer, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { SettingsCard } from './SettingsCard'
import { LabelMarginsEditor } from './LabelMarginsEditor'

const ASK = '__dialogo__'

type PrintMode = Awaited<ReturnType<typeof window.chentel.getLabelPrintMode>>
const MODES: { value: PrintMode; label: string; hint: string }[] = [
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

/**
 * Impresora de etiquetas de ESTA PC (la DYMO). Con una elegida, "Imprimir
 * etiqueta" va directo sin el diálogo del sistema. Se guarda en esta PC, no se
 * comparte con la otra.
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
  const options = [
    { value: ASK, label: 'Preguntar cada vez (diálogo del sistema)' },
    ...(printers ?? []).map((p) => ({ value: p.name, label: p.displayName }))
  ]
  const current = selected ?? ASK

  return (
    <SettingsCard
      title="Impresora de etiquetas"
      description="La DYMO de esta computadora. Si la eliges aquí, el botón “Imprimir etiqueta” imprime directo, sin preguntar. Cada PC guarda la suya."
    >
      {printers === null ? (
        <p className="text-base text-muted-foreground">Buscando impresoras…</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div
            role="radiogroup"
            aria-label="Impresora de etiquetas"
            className="flex flex-col gap-2"
          >
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={current === o.value}
                onClick={() => void choose(o.value === ASK ? null : o.value)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-base font-semibold transition-colors',
                  current === o.value
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border bg-card text-foreground hover:bg-accent'
                )}
              >
                <span
                  className={cn(
                    'size-5 shrink-0 rounded-full border-2',
                    current === o.value ? 'border-[6px] border-primary' : 'border-input'
                  )}
                  aria-hidden
                />
                {o.value !== ASK && <Printer className="size-5 shrink-0" aria-hidden />}
                {o.label}
              </button>
            ))}
          </div>
          {printers.length === 0 && (
            <p className="text-base text-muted-foreground">
              No se encontró ninguna impresora. Conecta y prende la DYMO, y da “Buscar de nuevo”.
            </p>
          )}
          {missing && (
            <p className="text-base font-semibold text-warning">
              La impresora elegida (“{selected}”) no aparece: revisa que esté conectada y prendida.
            </p>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-base font-semibold">Forma de imprimir</p>
            <p className="text-base text-muted-foreground">
              Si la etiqueta sale en blanco, girada o cortada, elige otra forma y da “Imprimir
              prueba” hasta que salga bien.
            </p>
            <div role="radiogroup" aria-label="Forma de imprimir" className="flex flex-col gap-2">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.value}
                  onClick={() => void chooseMode(m.value)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors',
                    mode === m.value
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-border bg-card text-foreground hover:bg-accent'
                  )}
                >
                  <span
                    className={cn(
                      'size-5 shrink-0 rounded-full border-2',
                      mode === m.value ? 'border-[6px] border-primary' : 'border-input'
                    )}
                    aria-hidden
                  />
                  <span>
                    <span className="block text-base font-semibold">{m.label}</span>
                    <span className="block text-sm text-muted-foreground">{m.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <LabelMarginsEditor />
          <div className="flex gap-3">
            <Button size="lg" variant="outline" disabled={busy} onClick={() => void test()}>
              <Printer aria-hidden /> {busy ? 'Imprimiendo…' : 'Imprimir prueba'}
            </Button>
            <Button size="lg" variant="ghost" onClick={() => void refresh()}>
              <RotateCw aria-hidden /> Buscar de nuevo
            </Button>
          </div>
        </div>
      )}
    </SettingsCard>
  )
}
