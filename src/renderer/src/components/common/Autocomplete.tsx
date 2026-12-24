import { useMemo, type ReactElement, type Ref } from 'react'
import { CirclePlus } from 'lucide-react'
import { normalizeText } from '@/lib/format'
import type { ListEdit } from '@/lib/hidden-suggestions'
import { bestMatches } from '@/lib/match'
import { RemovedHint } from './ListEditing'
import { SuggestInput } from './SuggestInput'

interface AutocompleteProps {
  value: string
  onChange: (value: string) => void
  suggestions: readonly string[]
  placeholder?: string
  maxLength?: number
  autoFocus?: boolean
  /** Abrir la lista al llegar al campo. Si no se dice, solo cuando ya tiene algo escrito */
  openOnFocus?: boolean
  inputRef?: Ref<HTMLInputElement>
  /** Enter sin lista abierta (o después de elegir): pasar al siguiente campo */
  onEnter?: (value: string) => void
  /** Texto de la pista cuando lo escrito no está en la lista */
  newHint?: (value: string) => string
  /** Texto cuando nada coincide y lo escrito no se va a guardar */
  emptyHint?: (value: string) => string
  /** Para quitar opciones con clic derecho (y regresarlas) */
  edit?: ListEdit
  /** Dónde buscar si no es solo en el texto que se ve (por ejemplo, con sinónimos) */
  searchText?: (item: string) => string
  id?: string
  'aria-label'?: string
}

const asIs = (item: string): string => item

/**
 * Campo de texto con sugerencias (la lista es la de SuggestInput).
 * - Busca sin importar acentos ni mayúsculas ("television" encuentra "Televisión") ni el orden
 *   de las palabras, y enseña primero lo que mejor coincide.
 * - Si lo escrito no está en la lista, avisa que se agregará como nuevo.
 */
export function Autocomplete({
  value,
  onChange,
  suggestions,
  onEnter,
  newHint,
  emptyHint,
  edit,
  searchText = asIs,
  ...input
}: Readonly<AutocompleteProps>): ReactElement {
  const options = useMemo(
    () => bestMatches(suggestions, value, searchText),
    [suggestions, value, searchText]
  )
  const key = normalizeText(value)
  const isNew = key !== '' && !suggestions.some((s) => normalizeText(s) === key)
  const empty = key !== '' && options.length === 0
  const removed = key !== '' && edit?.hidden.find((h) => normalizeText(h) === key)

  return (
    <SuggestInput
      {...input}
      value={value}
      onChange={onChange}
      options={options}
      optionKey={(item) => item}
      renderOption={(item) => <span className="line-clamp-2">{item}</span>}
      onChoose={(item) => {
        onChange(item)
        onEnter?.(item)
      }}
      onEnter={() => onEnter?.(value)}
      onRemove={edit?.remove}
      footer={
        edit && removed ? (
          <RemovedHint name={removed} onRestore={() => edit.restore(removed)} />
        ) : newHint && isNew ? (
          <p className="flex items-center gap-2 px-4 py-2.5 text-base text-muted-foreground">
            <CirclePlus className="size-5 shrink-0" aria-hidden />
            {newHint(value.trim())}
          </p>
        ) : emptyHint && empty ? (
          <p className="px-4 py-2.5 text-base text-muted-foreground">{emptyHint(value.trim())}</p>
        ) : null
      }
    />
  )
}
