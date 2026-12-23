import type { ReactElement } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

/** Lista desplegable para el control de un renglón de Configuración. */
export function OptionSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Elegir…'
}: Readonly<{
  label: string
  value: T | null
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  placeholder?: string
}>): ReactElement {
  return (
    <Select value={value ?? ''} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger
        aria-label={label}
        className="max-w-[22rem] min-w-[14rem] text-base data-[size=default]:h-11"
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="py-2.5 pl-3 text-base">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
