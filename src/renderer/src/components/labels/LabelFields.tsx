import type { ReactElement, ReactNode } from 'react'
import { Autocomplete } from '@/components/common/Autocomplete'
import { MoneyInput } from '@/components/common/MoneyInput'
import { TEXTAREA_CLASS } from '@/components/notes/styles'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ID_MAX,
  MAX_TEXT_LINES,
  type LabelForms,
  type LabelKind,
  type NoteLabel
} from '@/lib/labels'
import { cn } from '@/lib/utils'
import { IdField } from './IdField'
import {
  CPU_OPTIONS,
  MODEL_OPTIONS,
  OS_OPTIONS,
  RAM_OPTIONS,
  STORAGE_OPTIONS
} from './spec-options'

function Field({
  id,
  label,
  hint,
  className,
  children
}: Readonly<{
  id: string
  label: string
  hint?: string
  className?: string
  children: ReactNode
}>): ReactElement {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Los campos de cada tipo de etiqueta. Solo lo marcado con * hace falta. */
export function LabelFields({
  kind,
  forms,
  onChange,
  onIdChange,
  onPickNote
}: Readonly<{
  kind: LabelKind
  forms: LabelForms
  onChange: <K extends LabelKind>(kind: K, patch: Partial<LabelForms[K]>) => void
  onIdChange: (code: string) => void
  /** Eligieron la nota que tiene ese ID: se llenan sus datos */
  onPickNote: (note: NoteLabel) => void
}>): ReactElement {
  switch (kind) {
    case 'price':
      return (
        <Field id="l-price" label="Precio *">
          <MoneyInput
            id="l-price"
            autoFocus
            value={forms.price.price}
            onChange={(price) => onChange('price', { price })}
          />
        </Field>
      )
    case 'laptop': {
      const f = forms.laptop
      return (
        <div className="grid grid-cols-2 gap-4">
          <Field id="l-model" label="Modelo" hint="Corto, para que la letra salga grande">
            <Autocomplete
              id="l-model"
              autoFocus
              // Con "Cambiar algo" ya viene escrito: la lista no tapa los demás datos al llegar
              openOnFocus={false}
              maxLength={60}
              value={f.model}
              suggestions={MODEL_OPTIONS}
              onChange={(model) => onChange('laptop', { model })}
              placeholder="Ej. HP Pavilion 15"
            />
          </Field>
          <Field id="l-lprice" label="Precio">
            <MoneyInput
              id="l-lprice"
              value={f.price}
              onChange={(price) => onChange('laptop', { price })}
            />
          </Field>
          <Field id="l-cpu" label="Procesador">
            <Autocomplete
              id="l-cpu"
              value={f.cpu}
              suggestions={CPU_OPTIONS}
              onChange={(cpu) => onChange('laptop', { cpu })}
              placeholder="Ej. Intel Core i5"
            />
          </Field>
          <Field id="l-ram" label="RAM">
            <Autocomplete
              id="l-ram"
              value={f.ram}
              suggestions={RAM_OPTIONS}
              onChange={(ram) => onChange('laptop', { ram })}
              placeholder="Ej. 8 GB"
            />
          </Field>
          <Field id="l-storage" label="SSD o disco">
            <Autocomplete
              id="l-storage"
              value={f.storage}
              suggestions={STORAGE_OPTIONS}
              onChange={(storage) => onChange('laptop', { storage })}
              placeholder="Ej. 256 GB"
            />
          </Field>
          <Field id="l-os" label="Sistema">
            <Autocomplete
              id="l-os"
              value={f.os}
              suggestions={OS_OPTIONS}
              onChange={(os) => onChange('laptop', { os })}
              placeholder="Ej. Windows 11"
            />
          </Field>
        </div>
      )
    }
    case 'hotspot': {
      const f = forms.hotspot
      return (
        <div className="grid grid-cols-2 gap-4">
          <Field id="l-number" label="Número" className="col-span-2">
            <Input
              id="l-number"
              autoFocus
              inputMode="tel"
              maxLength={30}
              value={f.number}
              onChange={(e) => onChange('hotspot', { number: e.target.value })}
              placeholder="El teléfono de la línea"
            />
          </Field>
          <Field id="l-network" label="Nombre de la red">
            <Input
              id="l-network"
              maxLength={32}
              spellCheck={false}
              value={f.network}
              onChange={(e) => onChange('hotspot', { network: e.target.value })}
            />
          </Field>
          <Field id="l-password" label="Contraseña">
            <Input
              id="l-password"
              maxLength={63}
              spellCheck={false}
              className="font-mono"
              value={f.password}
              onChange={(e) => onChange('hotspot', { password: e.target.value })}
            />
          </Field>
        </div>
      )
    }
    case 'id': {
      const f = forms.id
      return (
        <div className="grid grid-cols-2 gap-4">
          <IdField value={f.code} onChange={onIdChange} onPick={onPickNote} />
          <Field id="l-phone" label="Teléfono">
            <Input
              id="l-phone"
              inputMode="tel"
              maxLength={ID_MAX.phone}
              value={f.phone}
              onChange={(e) => onChange('id', { phone: e.target.value })}
            />
          </Field>
          <Field id="l-client" label="Nombre">
            <Input
              id="l-client"
              maxLength={ID_MAX.clientName}
              value={f.clientName}
              onChange={(e) => onChange('id', { clientName: e.target.value })}
            />
          </Field>
          <Field id="l-device" label="Equipo">
            <Input
              id="l-device"
              maxLength={ID_MAX.device}
              value={f.device}
              onChange={(e) => onChange('id', { device: e.target.value })}
              placeholder="Ej. Laptop HP"
            />
          </Field>
          <Field id="l-defect" label="Falla">
            <Input
              id="l-defect"
              maxLength={ID_MAX.defect}
              value={f.defect}
              onChange={(e) => onChange('id', { defect: e.target.value })}
            />
          </Field>
          <Field id="l-date" label="Fecha">
            <Input
              id="l-date"
              type="date"
              value={f.date}
              onChange={(e) => onChange('id', { date: e.target.value })}
            />
          </Field>
        </div>
      )
    }
    case 'text':
      return (
        <Field
          id="l-text"
          label="Texto *"
          hint={`Hasta ${MAX_TEXT_LINES} renglones (con Enter). La letra se ajusta sola para llenar la etiqueta.`}
        >
          <textarea
            id="l-text"
            autoFocus
            rows={3}
            maxLength={120}
            className={TEXTAREA_CLASS}
            value={forms.text.text}
            onChange={(e) =>
              onChange('text', {
                text: e.target.value.split('\n').slice(0, MAX_TEXT_LINES).join('\n')
              })
            }
          />
        </Field>
      )
  }
}
