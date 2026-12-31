import { useState, type ReactElement } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { RemoveMenu, type RemoveAt } from './ListEditing'

export interface ChoiceOption {
  value: string
  label: string
  icon?: LucideIcon
}

interface ChoiceChipsProps {
  options: ChoiceOption[]
  /** Valor elegido (se compara sin importar mayúsculas) */
  value: string | null
  onChange: (value: string) => void
  /** Clic derecho en una opción → "Quitar de la lista" (solo en las que salen de lo escrito) */
  onRemove?: (value: string) => void
  /** "tile" = botones grandes con ícono; "chip" = botones compactos */
  variant?: 'tile' | 'chip'
  label: string
  /** Para poner el cursor aquí desde afuera (ver focusChoice en lib/focus.ts) */
  id?: string
  className?: string
}

/**
 * Elegir una opción de un clic. Cada opción es un botón normal, así que
 * funciona con Tab + Enter/Espacio y se ve claramente cuál está elegida.
 */
export function ChoiceChips({
  options,
  value,
  onChange,
  onRemove,
  variant = 'chip',
  label,
  id,
  className
}: Readonly<ChoiceChipsProps>): ReactElement {
  const selected = value?.trim().toLowerCase() ?? null
  const [menu, setMenu] = useState<RemoveAt | null>(null)
  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={label}
      className={cn(
        variant === 'tile' ? 'grid grid-cols-5 gap-2.5' : 'flex flex-wrap gap-2',
        className
      )}
    >
      {options.map((opt) => {
        const isSelected = selected === opt.value.trim().toLowerCase()
        const Icon = opt.icon
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onChange(opt.value)}
            onContextMenu={
              onRemove &&
              ((e) => {
                e.preventDefault()
                setMenu({ name: opt.value, x: e.clientX, y: e.clientY })
              })
            }
            className={cn(
              'relative cursor-pointer border-2 font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
              variant === 'tile'
                ? 'flex h-[5.5rem] flex-col items-center justify-center gap-1.5 rounded-xl px-2 text-base'
                : 'inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-base',
              isSelected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground hover:border-[#9ca3af] hover:bg-accent'
            )}
          >
            {Icon && <Icon className={variant === 'tile' ? 'size-7' : 'size-4'} aria-hidden />}
            <span className="leading-tight">{opt.label}</span>
            {isSelected && variant === 'tile' && (
              <Check className="absolute top-1.5 right-1.5 size-4" strokeWidth={3} aria-hidden />
            )}
            {isSelected && variant === 'chip' && (
              <Check className="size-4" strokeWidth={3} aria-hidden />
            )}
          </button>
        )
      })}
      {menu && onRemove && (
        <RemoveMenu at={menu} onRemove={() => onRemove(menu.name)} onClose={() => setMenu(null)} />
      )}
    </div>
  )
}
