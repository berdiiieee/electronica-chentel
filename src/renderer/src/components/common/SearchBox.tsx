import { useRef, type KeyboardEvent, type ReactElement } from 'react'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'

/** Buscador grande con botón para borrar (Esc también borra). */
export function SearchBox({
  value,
  onChange,
  label,
  placeholder,
  onEnter,
  autoFocus = true
}: Readonly<{
  value: string
  onChange: (v: string) => void
  label: string
  placeholder: string
  onEnter?: () => void
  autoFocus?: boolean
}>): ReactElement {
  const ref = useRef<HTMLInputElement>(null)
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'Enter') onEnter?.()
    if (e.key === 'Escape') onChange('')
  }
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        ref={ref}
        autoFocus={autoFocus}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="h-14 pr-12 pl-13 text-lg"
      />
      {value && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => {
            onChange('')
            ref.current?.focus()
          }}
          className="absolute top-1/2 right-3 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
        >
          <X className="size-5" aria-hidden />
        </button>
      )}
    </div>
  )
}
