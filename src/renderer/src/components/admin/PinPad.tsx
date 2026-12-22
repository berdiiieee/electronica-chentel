import { useEffect, type ReactElement } from 'react'
import { Delete } from 'lucide-react'
import { cn } from '@/lib/utils'

export const PIN_LENGTH = 4

/**
 * Teclado numérico grande para el PIN de 4 números. También acepta el teclado
 * de la computadora (números y Borrar). Al llegar a 4 números llama onComplete.
 */
export function PinPad({
  value,
  onChange,
  onComplete,
  disabled = false,
  label
}: Readonly<{
  value: string
  onChange: (value: string) => void
  onComplete?: (value: string) => void
  disabled?: boolean
  label: string
}>): ReactElement {
  function press(digit: string): void {
    if (disabled || value.length >= PIN_LENGTH) return
    const next = value + digit
    onChange(next)
    if (next.length === PIN_LENGTH) onComplete?.(next)
  }
  function erase(): void {
    if (!disabled) onChange(value.slice(0, -1))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (/^\d$/.test(e.key)) {
        e.preventDefault()
        press(e.key)
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        erase()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="flex flex-col items-center gap-5">
      <div
        role="status"
        aria-label={`${label}: ${value.length} de ${PIN_LENGTH} números`}
        className="flex gap-3"
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span
            key={i}
            className={cn(
              'flex size-14 items-center justify-center rounded-xl border-2 text-3xl font-bold',
              i < value.length
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-input bg-card'
            )}
          >
            {i < value.length ? '●' : ''}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <PadButton key={d} onClick={() => press(d)} disabled={disabled}>
            {d}
          </PadButton>
        ))}
        <PadButton onClick={erase} disabled={disabled || !value} aria-label="Borrar un número">
          <Delete className="size-7" aria-hidden />
        </PadButton>
        <PadButton onClick={() => press('0')} disabled={disabled}>
          0
        </PadButton>
        <span />
      </div>
    </div>
  )
}

function PadButton({ children, ...props }: Readonly<React.ComponentProps<'button'>>): ReactElement {
  return (
    <button
      type="button"
      className="flex h-16 w-20 cursor-pointer items-center justify-center rounded-xl border border-input bg-card text-2xl font-bold shadow-xs transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 active:bg-primary-soft disabled:pointer-events-none disabled:opacity-40"
      {...props}
    >
      {children}
    </button>
  )
}
