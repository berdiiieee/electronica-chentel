import { useEffect, useState, type ReactElement } from 'react'
import { LayoutTemplate, Printer, RotateCw, Scan, Tag, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InfoBar } from '@/components/common/InfoBar'
import { toast } from '@/hooks/use-toast'
import { withActivity } from '@/lib/activity'
import { getAutoLabel, setAutoLabel, type AutoLabel } from '@/lib/preferences'
import { OptionSelect } from './OptionSelect'
import { SettingsExpander, SettingsGroup, SettingsRow } from './rows'
import { LabelLayoutEditor } from './LabelLayoutEditor'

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

const AUTO: { value: '0' | '1' | '2'; label: string }[] = [
  { value: '0', label: 'No, con el botón' },
  { value: '1', label: 'Sí, 1 copia' },
  { value: '2', label: 'Sí, 2 copias' }
]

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
  const [searching, setSearching] = useState(false)
  const [auto, setAuto] = useState<AutoLabel>(getAutoLabel)

  async function refresh(): Promise<number> {
    const [list, current, currentMode] = await Promise.all([
      window.chentel.listPrinters(),
      window.chentel.getLabelPrinter(),
      window.chentel.getLabelPrintMode()
    ])
    setPrinters(list)
    setSelected(current)
    setMode(currentMode)
    return list.length
  }

  async function searchAgain(): Promise<void> {
    setSearching(true)
    try {
      const count = await withActivity('Buscando impresoras…', refresh)
      if (count === 0)
        toast({
          title: 'No se encontró ninguna impresora',
          description: 'Conecta y prende la DYMO, y busca de nuevo.',
          variant: 'destructive'
        })
      else toast({ title: count === 1 ? 'Hay 1 impresora' : `Hay ${count} impresoras` })
    } finally {
      setSearching(false)
    }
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
    toast({
      title: `Se va a imprimir con la ${MODES.find((m) => m.value === value)?.label ?? 'forma elegida'}`,
      description: 'Da “Imprimir prueba” para ver cómo sale.'
    })
  }

  async function test(): Promise<void> {
    setBusy(true)
    try {
      const r = await withActivity('Imprimiendo…', () => window.chentel.printTestLabel())
      if (r.ok) toast({ title: 'Etiqueta de prueba enviada' })
      else if (!r.cancelled)
        toast({ title: 'No se imprimió', description: r.error, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const missing = selected && printers && !printers.some((p) => p.name === selected)
  const chosen = printers?.find((p) => p.name === selected)
  const options = [
    { value: ASK, label: 'Preguntar cada vez' },
    ...(printers ?? []).map((p) => ({ value: p.name, label: p.displayName })),
    // La elegida sigue en la lista aunque esté apagada, para que se vea cuál es
    ...(missing ? [{ value: selected, label: `${selected} (no aparece)` }] : [])
  ]
  const printerText =
    printers === null
      ? 'Buscando impresoras…'
      : selected
        ? `Imprime directo en “${chosen?.displayName ?? selected}”, sin preguntar`
        : 'Se abre la ventana de Windows para elegir impresora cada vez'

  return (
    <SettingsGroup
      title="Etiquetas (DYMO)"
      description="La impresora de esta computadora y cómo sale la etiqueta. Cada PC guarda lo suyo."
    >
      {missing && (
        <InfoBar tone="warning" title="No aparece la impresora.">
          Revisa que “{selected}” esté conectada y prendida, y busca de nuevo.
        </InfoBar>
      )}
      <SettingsRow
        id="opt-impresora"
        icon={Printer}
        title="Impresora de etiquetas"
        description={printerText}
      >
        <OptionSelect
          label="Impresora de etiquetas"
          value={printers === null ? null : (selected ?? ASK)}
          options={options}
          onChange={(v) => void choose(v === ASK ? null : v)}
          placeholder="Buscando…"
        />
        <Button
          variant="outline"
          size="icon"
          title="Buscar impresoras de nuevo"
          aria-label="Buscar impresoras de nuevo"
          disabled={searching}
          onClick={() => void searchAgain()}
        >
          <RotateCw className={searching ? 'animate-spin' : undefined} aria-hidden />
        </Button>
      </SettingsRow>
      <SettingsRow
        id="opt-sola"
        icon={Zap}
        title="Imprimir la etiqueta al guardar la nota"
        description={
          auto > 0 && !selected && printers !== null
            ? 'Elige arriba la impresora: si no, cada vez va a preguntar en cuál.'
            : 'Al dar “Guardar nota” sale sola, una por aparato'
        }
      >
        <OptionSelect
          label="Imprimir la etiqueta al guardar la nota"
          value={String(auto) as '0' | '1' | '2'}
          options={AUTO}
          onChange={(v) => {
            const copies = Number(v) as AutoLabel
            setAutoLabel(copies)
            setAuto(copies)
          }}
        />
      </SettingsRow>
      <SettingsRow
        id="opt-forma"
        icon={Scan}
        title="Forma de imprimir"
        description={
          <>
            {MODES.find((m) => m.value === mode)?.hint} Si sale en blanco, girada o muy chiquita,
            prueba otra.
          </>
        }
      >
        <OptionSelect
          label="Forma de imprimir"
          value={mode}
          options={MODES}
          onChange={(v) => void chooseMode(v)}
        />
      </SettingsRow>
      <SettingsExpander
        id="opt-acomodo"
        icon={LayoutTemplate}
        title="Acomodar la etiqueta"
        description="Márgenes, diseño y tamaño de letra, con vista previa"
      >
        <LabelLayoutEditor />
      </SettingsExpander>
      <SettingsRow
        id="opt-prueba"
        icon={Tag}
        title="Etiqueta de prueba"
        description="Sale con un marco en la orilla, para ver si algún lado se corta"
      >
        <Button disabled={busy} onClick={() => void test()}>
          <Printer aria-hidden /> {busy ? 'Imprimiendo…' : 'Imprimir prueba'}
        </Button>
      </SettingsRow>
    </SettingsGroup>
  )
}
