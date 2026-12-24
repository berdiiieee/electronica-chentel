import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Los renglones de una lista para elegir, con su propio scroll. La opción marcada siempre
 * queda a la vista: al bajar con las flechas, la lista se mueve con ella.
 */
export function OptionList<T>({
  id,
  options,
  optionKey,
  renderOption,
  highlight,
  onHighlight,
  onChoose,
  onMenu,
  className,
  rowClassName
}: Readonly<{
  /** Las opciones llevan `${id}-0`, `${id}-1`… (para que el lector de pantalla diga cuál va) */
  id: string
  options: readonly T[]
  optionKey: (option: T) => string
  renderOption: (option: T) => ReactNode
  /** Renglón marcado, o -1 */
  highlight: number
  onHighlight: (index: number) => void
  onChoose: (option: T, index: number) => void
  /** Clic derecho en un renglón */
  onMenu?: (option: T, at: { x: number; y: number }) => void
  className?: string
  rowClassName?: string
}>): ReactElement {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const list = box.current
    const row = list?.children[highlight]
    if (!list || !(row instanceof HTMLElement)) return
    // Solo se mueve la lista, no toda la pantalla
    const bottom = row.offsetTop + row.offsetHeight
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight
  }, [highlight, options])

  return (
    <div ref={box} role="presentation" className={cn('relative overflow-y-auto', className)}>
      {options.map((option, i) => (
        <button
          key={optionKey(option)}
          id={`${id}-${i}`}
          type="button"
          role="option"
          aria-selected={i === highlight}
          tabIndex={-1}
          onClick={() => onChoose(option, i)}
          onContextMenu={
            onMenu &&
            ((e) => {
              e.preventDefault()
              onMenu(option, { x: e.clientX, y: e.clientY })
            })
          }
          // Si la lista se movió con las flechas, el mouse quieto encima no cambia lo marcado
          onMouseMove={(e) => {
            if (i !== highlight && (e.movementX || e.movementY)) onHighlight(i)
          }}
          className={cn(
            'flex w-full cursor-pointer items-center text-left text-base text-foreground',
            i === highlight && 'bg-primary-soft',
            rowClassName
          )}
        >
          {renderOption(option)}
        </button>
      ))}
    </div>
  )
}
