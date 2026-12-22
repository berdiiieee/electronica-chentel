import type { ReactElement } from 'react'
import { Input } from '@/components/ui/input'

/** Campo de dinero con el signo $ adelante. */
export function MoneyInput({
  id,
  value,
  onChange,
  placeholder,
  autoFocus
}: Readonly<{
  id: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
}>): ReactElement {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base text-muted-foreground">
        $
      </span>
      <Input
        id={id}
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        className="pl-7"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
