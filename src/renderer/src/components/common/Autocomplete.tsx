import { useId, useMemo, useState, type ReactElement, type Ref } from 'react'
import { CirclePlus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { normalizeText } from '@/lib/format'

interface AutocompleteProps {
  value: string
  onChange: (value: string) => void
  suggestions: string[]
  placeholder?: string
  inputRef?: Ref<HTMLInputElement>
  /** Enter sin lista abierta (o después de elegir): pasar al siguiente campo */
  onEnter?: (value: string) => void
  /** Texto de la pista cuando lo escrito no está en la lista */
  newHint?: (value: string) => string
  maxItems?: number
  /** Regla propia para decidir si una sugerencia coincide (por ejemplo, sinónimos) */
  filter?: (item: string, normalizedQuery: string) => boolean
  id?: string
  'aria-label'?: string
}

/**
 * Campo de texto con sugerencias.
 * - Flechas ↑↓ para moverse, Enter para elegir, Esc para cerrar.
 * - Vacío, la lista sale con ↓, al escribir o con un clic (no solo por tener el foco).
 * - Busca sin importar acentos ni mayúsculas ("television" encuentra "Televisión").
 * - Si lo escrito no está en la lista, avisa que se agregará como nuevo.
 */
export function Autocomplete({
  value,
  onChange,
  suggestions,
  placeholder,
  inputRef,
  onEnter,
  newHint,
  maxItems = 8,
  filter,
  id,
  'aria-label': ariaLabel
}: Readonly<AutocompleteProps>): ReactElement {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)

  const query = normalizeText(value)
  const filtered = useMemo(() => {
    const matches = filter ?? ((s: string, q: string) => normalizeText(s).includes(q))
    const list = query ? suggestions.filter((s) => matches(s, query)) : suggestions
    return list.slice(0, maxItems)
  }, [suggestions, query, maxItems, filter])

  const exactMatch = suggestions.some((s) => normalizeText(s) === query)
  const showNewHint = !!newHint && query.length > 0 && !exactMatch
  const isOpen = open && (filtered.length > 0 || showNewHint)

  function choose(item: string): void {
    onChange(item)
    setOpen(false)
    setHighlight(-1)
    onEnter?.(item)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setHighlight((h) => Math.min(h + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, -1))
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
      }
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (isOpen && highlight >= 0 && filtered[highlight]) {
        choose(filtered[highlight])
      } else {
        setOpen(false)
        onEnter?.(value)
      }
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        ref={inputRef}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setHighlight(-1)
        }}
        // Al llegar al campo solo (por ejemplo, al elegir al cliente) la lista no se abre:
        // tapaba medio formulario. Se abre al escribir, con ↓ o con un clic en el campo.
        onFocus={() => value && setOpen(true)}
        onMouseDown={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />
      {isOpen && (
        <div
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1.5 max-h-80 w-full overflow-auto rounded-xl border border-border bg-popover py-1 shadow-lg"
        >
          {filtered.map((item, i) => (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={i === highlight}
              tabIndex={-1}
              // mousedown evita que el campo pierda el foco antes de elegir
              onMouseDown={(e) => {
                e.preventDefault()
                choose(item)
              }}
              onMouseEnter={() => setHighlight(i)}
              className={cn(
                'flex w-full cursor-pointer items-center px-4 py-2.5 text-left text-base',
                i === highlight ? 'bg-primary-soft text-primary' : 'text-foreground'
              )}
            >
              {item}
            </button>
          ))}
          {showNewHint && (
            <div className="flex items-center gap-2 border-t border-border px-4 py-2.5 text-base text-muted-foreground">
              <CirclePlus className="size-5 shrink-0" aria-hidden />
              {newHint(value.trim())}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
