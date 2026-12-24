import { useState, type ReactElement } from 'react'
import { ChevronDown } from 'lucide-react'
import { Autocomplete } from '@/components/common/Autocomplete'
import {
  CPU_OPTIONS,
  MODEL_OPTIONS,
  OS_OPTIONS,
  RAM_OPTIONS,
  STORAGE_OPTIONS
} from '@/components/labels/spec-options'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import type { SpecsForm } from './specs'

/**
 * Datos para la etiqueta de una laptop o PC. Son opcionales, así que van cerrados; si el
 * producto ya los tiene, se abren solos.
 */
export function SpecsSection({
  form,
  onChange
}: Readonly<{
  form: SpecsForm
  onChange: (patch: Partial<SpecsForm>) => void
}>): ReactElement {
  const [open, setOpen] = useState(
    () => !!(form.shortName || form.cpu || form.ram || form.storage || form.os)
  )
  const fields = [
    ['cpu', 'Procesador', CPU_OPTIONS, 'Ej. Intel Core i5'],
    ['ram', 'RAM', RAM_OPTIONS, 'Ej. 8 GB'],
    ['storage', 'SSD o disco', STORAGE_OPTIONS, 'Ej. 256 GB'],
    ['os', 'Sistema', OS_OPTIONS, 'Ej. Windows 11']
  ] as const

  return (
    <div className="rounded-lg border border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-4 py-3 text-left text-base outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <span>
          <span className="font-semibold">Datos para la etiqueta de laptop o PC</span>{' '}
          <span className="text-muted-foreground">(opcional)</span>
        </span>
        <ChevronDown
          className={cn('size-5 shrink-0 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <div className="grid grid-cols-2 gap-4 px-4 pt-1 pb-4">
          <div className="col-span-2 flex flex-col gap-1.5">
            <Label htmlFor="sp-name">Modelo corto</Label>
            <Autocomplete
              id="sp-name"
              maxLength={60}
              value={form.shortName}
              suggestions={MODEL_OPTIONS}
              onChange={(shortName) => onChange({ shortName })}
              placeholder="Ej. HP Pavilion 15"
            />
          </div>
          {fields.map(([key, label, suggestions, placeholder]) => (
            <div key={key} className="flex flex-col gap-1.5">
              <Label htmlFor={`sp-${key}`}>{label}</Label>
              <Autocomplete
                id={`sp-${key}`}
                value={form[key]}
                suggestions={suggestions}
                placeholder={placeholder}
                onChange={(v) => onChange({ [key]: v })}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
