import type { ReactElement } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Número con botones − y + (copias, márgenes, tamaño de letra). El mismo control
 * en todo el programa.
 */
export function Stepper({
  label,
  value,
  text,
  onStep,
  canDown,
  canUp,
  disabled,
  size = 'default',
  className
}: Readonly<{
  /** Para lectores de pantalla y los botones: "Menos {label}", "Más {label}" */
  label: string
  value: number | null
  /** Cómo se muestra el número (por defecto, tal cual) */
  text?: string
  onStep: (direction: -1 | 1) => void
  canDown: boolean
  canUp: boolean
  disabled?: boolean
  size?: 'sm' | 'default'
  className?: string
}>): ReactElement {
  const btn = size === 'sm' ? 'icon-sm' : 'icon'
  return (
    <div role="group" aria-label={label} className={cn('flex items-center gap-1.5', className)}>
      <Button
        variant="outline"
        size={btn}
        aria-label={`Menos ${label}`}
        disabled={disabled || value === null || !canDown}
        onClick={() => onStep(-1)}
      >
        <Minus aria-hidden />
      </Button>
      <span
        className={cn(
          'text-center font-bold tabular-nums',
          size === 'sm' ? 'min-w-8 text-lg' : 'min-w-20 text-lg'
        )}
        aria-live="polite"
      >
        {value === null ? '…' : (text ?? value)}
      </span>
      <Button
        variant="outline"
        size={btn}
        aria-label={`Más ${label}`}
        disabled={disabled || value === null || !canUp}
        onClick={() => onStep(1)}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  )
}
