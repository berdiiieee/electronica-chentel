import {
  useId,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { RemoveMenu } from './ListEditing'
import { OptionList } from './OptionList'

/** Cuántos renglones se ven sin mover la lista. Si hay más, se dice cuántos son */
const VISIBLE = 8
/** Nadie recorre cientos de renglones: con más letras aparece lo que falta */
const MAX_ROWS = 60
/** Espacio entre el campo, la lista y la orilla */
const GAP = 12

export interface SuggestInputProps<T> extends Pick<
  ComponentProps<'input'>,
  | 'id'
  | 'placeholder'
  | 'maxLength'
  | 'autoFocus'
  | 'className'
  | 'inputMode'
  | 'aria-label'
  | 'aria-describedby'
> {
  value: string
  onChange: (value: string, event: ChangeEvent<HTMLInputElement>) => void
  /** Lo que coincide con lo escrito, ya en orden (ver lib/match.ts → bestMatches) */
  options: readonly T[]
  optionKey: (option: T) => string
  renderOption: (option: T) => ReactNode
  onChoose: (option: T) => void
  /** Clic derecho en un renglón → "Quitar de la lista". Sin esto, el clic derecho no hace nada */
  onRemove?: (option: T) => void
  /** Enter sin nada marcado en la lista */
  onEnter?: () => void
  /** Esc con la lista abierta (además de cerrarla) */
  onEscape?: () => void
  onBlur?: () => void
  inputRef?: Ref<HTMLInputElement>
  /** Título de la lista ("Lo más común con este aparato") */
  heading?: string
  /** Qué decir en vez de "N opciones…" (por ejemplo, si solo llegaron las primeras); null = nada */
  countNote?: ReactNode
  /** Renglón de abajo que no se elige ("se agregará como marca nueva") */
  footer?: ReactNode
  /** Abrir la lista al llegar al campo. Si no se dice, solo cuando ya tiene algo escrito */
  openOnFocus?: boolean
  /** Elegir no la cierra (para agregar varias cosas seguidas) */
  keepOpen?: boolean
  /** La primera ya sale marcada: Enter la elige sin usar las flechas */
  autoHighlight?: boolean
  /** Por ejemplo, para que la lista sea más ancha que el campo */
  listClassName?: string
}

/**
 * Campo de texto con una lista de sugerencias. Es la base de todos los que sugieren algo
 * (aparato, marca, falla, producto, ID de una nota, opciones de Configuración…), para que
 * ninguno se sature:
 * - se ven 8 renglones; si hay más, tiene scroll y abajo dice cuántos son,
 * - si abajo del campo no cabe, la lista sale arriba,
 * - ↑↓ para moverse, Enter para elegir, Esc para cerrar,
 * - donde tiene sentido, clic derecho quita ese renglón de la lista.
 */
export function SuggestInput<T>({
  value,
  onChange,
  options,
  optionKey,
  renderOption,
  onChoose,
  onRemove,
  onEnter,
  onEscape,
  onBlur,
  inputRef,
  heading,
  countNote,
  footer,
  openOnFocus,
  keepOpen = false,
  autoHighlight = false,
  listClassName,
  ...input
}: Readonly<SuggestInputProps<T>>): ReactElement {
  const listId = useId()
  const [open, setOpen] = useState(false)
  // Se recuerda cuál opción es, no en qué renglón va: si la lista cambia (llegó otra búsqueda),
  // Enter no debe elegir a la que ahora quedó en ese lugar
  const [marked, setMarked] = useState<string | null>(null)
  /** Menú de clic derecho abierto: en qué opción y dónde */
  const [menu, setMenu] = useState<{ option: T; x: number; y: number } | null>(null)

  const rows = options.slice(0, MAX_ROWS)
  const first = autoHighlight && rows.length > 0 ? 0 : -1
  const at = marked === null ? -1 : rows.findIndex((row) => optionKey(row) === marked)
  const highlight = at >= 0 ? at : first
  const isOpen = open && (rows.length > 0 || !!footer)

  const howMany =
    options.length > VISIBLE &&
    `${options.length} opciones. Escribe ${value.trim() ? 'más' : 'las primeras'} letras para encontrarla más rápido.`
  const note = countNote === undefined ? howMany : countNote

  function mark(row: number): void {
    const option = rows[Math.min(row, rows.length - 1)]
    setMarked(option === undefined ? null : optionKey(option))
  }

  function choose(option: T): void {
    setOpen(keepOpen)
    setMarked(null)
    onChoose(option)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      mark(isOpen ? highlight + 1 : 0)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      mark(Math.max(highlight - 1, first))
    } else if (e.key === 'Escape') {
      if (!isOpen) return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      onEscape?.()
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (isOpen && rows[highlight]) choose(rows[highlight])
      else {
        setOpen(false)
        onEnter?.()
      }
    }
  }

  return (
    <div className="relative">
      <Input
        {...input}
        ref={inputRef}
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={isOpen && highlight >= 0 ? `${listId}-${highlight}` : undefined}
        value={value}
        onChange={(e) => {
          onChange(e.target.value, e)
          setOpen(true)
          setMarked(null)
        }}
        // Al llegar a un campo vacío (por ejemplo, al elegir al cliente) la lista no se abre
        // sola: tapaba medio formulario. Se abre al escribir, con ↓ o con un clic.
        onFocus={() => {
          if (openOnFocus ?? value !== '') setOpen(true)
        }}
        onMouseDown={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setMarked(null)
          setMenu(null)
          onBlur?.()
        }}
        onKeyDown={handleKeyDown}
      />
      {isOpen && (
        <div
          ref={fitList}
          // El campo no pierde el cursor al dar clic en la lista ni al usar su barra de scroll
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            'absolute top-full left-0 z-30 mt-1.5 flex w-full flex-col overflow-hidden rounded-xl border border-border bg-popover shadow-lg data-above:top-auto data-above:bottom-full data-above:mt-0 data-above:mb-1.5',
            listClassName
          )}
        >
          {heading && (
            <p className="shrink-0 px-4 pt-2 pb-1 text-sm font-semibold text-muted-foreground">
              {heading}
            </p>
          )}
          <div
            id={listId}
            role="listbox"
            aria-label={heading ?? input['aria-label']}
            className="flex min-h-0 flex-col"
          >
            {rows.length > 0 && (
              <OptionList
                id={listId}
                options={rows}
                optionKey={optionKey}
                renderOption={renderOption}
                highlight={highlight}
                onHighlight={mark}
                onChoose={choose}
                onMenu={onRemove && ((option: T, at) => setMenu({ option, ...at }))}
                className="max-h-[21rem] py-1"
                rowClassName="gap-2.5 px-4 py-2"
              />
            )}
          </div>
          {note && (
            <p className="shrink-0 border-t border-border px-4 py-2 text-sm text-muted-foreground">
              {note}
            </p>
          )}
          {footer && (
            <div className={cn('shrink-0', rows.length > 0 && 'border-t border-border')}>
              {footer}
            </div>
          )}
          {menu && onRemove && (
            <RemoveMenu
              at={{ name: optionKey(menu.option), x: menu.x, y: menu.y }}
              onRemove={() => onRemove(menu.option)}
              onClose={() => setMenu(null)}
            />
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Ref de la lista abierta: la pone arriba del campo si abajo no cabe y no la deja pasar de la
 * orilla de la ventana (o del diálogo o tarjeta donde está). Se revisa otra vez si se mueve la
 * pantalla o cambian los renglones.
 */
function fitList(popup: HTMLDivElement | null): (() => void) | undefined {
  const field = popup?.parentElement
  if (!popup || !field) return
  const fit = (): void => {
    const at = field.getBoundingClientRect()
    let top = 0
    let bottom = window.innerHeight
    for (let el = field.parentElement; el; el = el.parentElement) {
      if (getComputedStyle(el).overflowY === 'visible') continue
      const edge = el.getBoundingClientRect()
      top = Math.max(top, edge.top)
      bottom = Math.min(bottom, edge.bottom)
    }
    const below = bottom - at.bottom - GAP
    const above = at.top - top - GAP
    // Lo que mediría sin recortarla: lo de ahora más los renglones que tiene escondidos
    const list = popup.querySelector<HTMLElement>('[role="presentation"]')
    const full = list
      ? Math.min(list.scrollHeight, parseFloat(getComputedStyle(list).maxHeight))
      : 0
    const height = popup.offsetHeight - (list?.clientHeight ?? 0) + full
    // Si ya estaba arriba se queda ahí: que no brinque de lado a lado al ir escribiendo
    const goesUp = above > below && (height > below || popup.hasAttribute('data-above'))
    popup.toggleAttribute('data-above', goesUp)
    popup.style.maxHeight = `${Math.max(goesUp ? above : below, 0)}px`
  }
  const onScroll = (e: Event): void => {
    if (!(e.target instanceof Node && popup.contains(e.target))) fit()
  }
  fit()
  const rows = new MutationObserver(fit)
  rows.observe(popup, { childList: true, subtree: true })
  window.addEventListener('resize', fit)
  window.addEventListener('scroll', onScroll, true)
  return () => {
    rows.disconnect()
    window.removeEventListener('resize', fit)
    window.removeEventListener('scroll', onScroll, true)
  }
}
