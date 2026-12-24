import { useMemo, type ReactElement, type Ref } from 'react'
import { Plus } from 'lucide-react'
import { cleanList, normalizeText, splitList } from '@/lib/format'
import type { ListEdit } from '@/lib/hidden-suggestions'
import { bestMatches } from '@/lib/match'
import { RemovedHint } from './ListEditing'
import { SuggestInput } from './SuggestInput'

interface ListAutocompleteProps {
  /** Lista separada por comas: "Control, Base" */
  value: string
  onChange: (value: string) => void
  suggestions: string[]
  /** Texto arriba de la lista ("Lo más común con este aparato") */
  heading?: string
  placeholder?: string
  inputRef?: Ref<HTMLInputElement>
  /** Para quitar opciones con clic derecho (y regresarlas) */
  edit?: ListEdit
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
  edit,
  onEnter,
  ...input
}: Readonly<ListAutocompleteProps>): ReactElement {
  // Solo se busca con lo que va después de la última coma
  const lastComma = value.lastIndexOf(',')
  const before = lastComma >= 0 ? value.slice(0, lastComma + 1) : ''
  const query = value.slice(lastComma + 1)

  const options = useMemo(() => {
    const chosen = new Set(splitList(before).map(normalizeText))
    const left = suggestions.filter((s) => !chosen.has(normalizeText(s)))
    return bestMatches(left, query, (s) => s)
  }, [suggestions, before, query])

  const removed = edit?.hidden.find((h) => normalizeText(h) === normalizeText(query))

  function finish(): void {
    const clean = cleanList(value)
    if (clean !== value) onChange(clean)
  }

  return (
    <SuggestInput
      {...input}
      value={value}
      onChange={onChange}
      options={options}
      optionKey={(item) => item}
      renderOption={(item) => (
        <>
          <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {item}
        </>
      )}
      onChoose={(item) => onChange([...splitList(before), item].join(', ') + ', ')}
      onRemove={edit?.remove}
      footer={
        edit && removed && <RemovedHint name={removed} onRestore={() => edit.restore(removed)} />
      }
      onEnter={() => {
        finish()
        onEnter?.()
      }}
      onBlur={finish}
      openOnFocus
      keepOpen
    />
  )
}
