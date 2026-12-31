import type { ComponentProps, ReactElement } from 'react'
import { Input } from '@/components/ui/input'
import { cleanNumber } from '@/lib/format'

/**
 * Campo de números. Es de texto y solo deja escribir números: los de `type="number"` cambiaban
 * solos al mover la rueda del ratón encima, y así se guardaron precios que nadie escribió.
 */
export function NumberInput({
  decimals = 0,
  value,
  onChange,
  ...props
}: Readonly<
  Omit<ComponentProps<typeof Input>, 'type' | 'value' | 'onChange'> & {
    /** Cuántos decimales acepta (0: solo enteros) */
    decimals?: number
    value: string
    onChange: (v: string) => void
  }
>): ReactElement {
  return (
    <Input
      inputMode={decimals > 0 ? 'decimal' : 'numeric'}
      value={value}
      onChange={(e) => onChange(cleanNumber(e.target.value, decimals))}
      {...props}
    />
  )
}
