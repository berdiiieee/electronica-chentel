import { useId, useMemo, useState, type ReactElement, type Ref } from 'react'
import { Plus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { cleanList, normalizeText, splitList } from '@/lib/format'

interface ListAutocompleteProps {
  /** Lista separada por comas: "Control, Base" */
  value: string
  onChange: (value: string) => void
  suggestions: string[]
  /** Texto arriba de la lista ("Lo más común con este aparato") */
  heading?: string
  placeholder?: string
  inputRef?: Ref<HTMLInputElement>
  /** Enter sin nada marcado en la lista: pasar al siguiente campo */
  onEnter?: () => void
  id?: string
  'aria-label'?: string
}

/**
 * Campo de texto libre para varias cosas separadas por coma ("Control, Base, 2 tornillos"),
 * con sugerencias. Elegir una la agrega al final y deja la lista abierta para la siguiente;
 * lo que ya está escrito no se vuelve a ofrecer. Al salir del campo se acomodan las comas.
 */
export function ListAutocomplete({
  value,
  onChange,
  suggestions,
  heading,
  placeholder,
  inputRef,
  onEnter,
  id,
  'aria-label': ariaLabel
}: Readonly<ListAutocompleteProps>): ReactElement {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)

  // Solo se busca con lo que va después de la última coma
  const lastComma = value.lastIndexOf(',')
  const before = lastComma >= 0 ? value.slice(0, lastComma + 1) : ''
  const query = normalizeText(value.slice(lastComma + 1))

  const filtered = useMemo(() => {
    const chosen = new Set(splitList(before).map(normalizeText))
    return suggestions.filter((s) => {
      const key = normalizeText(s)
      return !chosen.has(key) && (!query || key.includes(query))
    })
  }, [suggestions, before, query])
  const isOpen = open && filtered.length > 0

  function choose(item: string): void {
    const head = splitList(before)
    onChange([...head, item].join(', ') + ', ')
    setHighlight(-1)
    setOpen(true)
  }

  function finish(): void {
    const clean = cleanList(value)
    if (clean !== value) onChange(clean)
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
        finish()
        onEnter?.()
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
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setHighlight(-1)
        }}
        onFocus={() => setOpen(true)}
        onMouseDown={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          finish()
        }}
        onKeyDown={handleKeyDown}
      />
      {isOpen && (
        <div
          id={listId}
          role="listbox"
          aria-label={heading}
          className="absolute z-30 mt-1.5 max-h-80 w-full overflow-auto rounded-xl border border-border bg-popover py-1 shadow-lg"
        >
          {heading && (
            <p className="px-4 pt-1.5 pb-1 text-sm font-semibold text-muted-foreground">
              {heading}
            </p>
          )}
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
                'flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-base',
                i === highlight ? 'bg-primary-soft text-primary' : 'text-foreground'
              )}
            >
              <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
