import { useEffect, useState, type ReactElement } from 'react'
import { Printer, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { SettingsCard } from './SettingsCard'

const ASK = '__dialogo__'

/**
 * Impresora de etiquetas de ESTA PC (la DYMO). Con una elegida, "Imprimir
 * etiqueta" va directo sin el diálogo del sistema. Se guarda en esta PC, no se
 * comparte con la otra.
 */
export function LabelPrinterCard(): ReactElement {
  const [printers, setPrinters] = useState<{ name: string; displayName: string }[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh(): Promise<void> {
    const [list, current] = await Promise.all([
      window.chentel.listPrinters(),
      window.chentel.getLabelPrinter()
    ])
    setPrinters(list)
    setSelected(current)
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
