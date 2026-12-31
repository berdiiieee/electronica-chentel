import type { ReactElement } from 'react'
import { NumberInput } from './NumberInput'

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
      <NumberInput
        id={id}
        decimals={2}
        className="pl-7"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={onChange}
      />
    </div>
  )
}
