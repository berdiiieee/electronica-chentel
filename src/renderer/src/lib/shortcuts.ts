import { useEffect } from 'react'

/**
 * Los atajos de teclado, todos en un solo lugar (el usuario pidió acomodarlos de cero, 23 dic
 * 2026). La idea es que nadie tenga que aprendérselos:
 * - F2 a F8 van a lo que está en el menú, en el mismo orden, y la tecla sale a un lado;
 * - F9 presiona el botón negro de lo que está al frente, y ese botón dice "F9";
 * - Esc cierra o regresa, y F1 enseña la lista completa (layout/ShortcutsDialog.tsx).
 * Quien los escucha es layout/use-shortcuts.ts.
 */
export const SECTIONS = [
  { key: 'F2', to: '/notes/new', label: 'Nueva nota' },
  { key: 'F3', to: '/notes', label: 'Notas' },
  { key: 'F4', to: '/clients', label: 'Clientes' },
  { key: 'F5', to: '/products', label: 'Mis productos' },
  { key: 'F6', to: '/partes', label: 'Partes' },
  { key: 'F7', to: '/labels', label: 'Etiquetas' },
  { key: 'F8', to: '/stats', label: 'Estadísticas' }
] as const

export const HELP_KEY = 'F1'
export const MAIN_KEY = 'F9'

/* ------------------------------ lo que está al frente ------------------------------ */

/** La ventana abierta (la de más arriba, si hay varias) */
export function openDialog(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')
  return all[all.length - 1] ?? null
}

/**
 * El botón negro de cada pantalla lleva `data-main-key`; el de una ventana es el negro de su pie.
 * El letrero "F9" se lo pone main.css a los mismos: si cambias esto, cambia los dos.
 */
const MAIN_BUTTON =
  '[data-main-key], [data-slot="dialog-footer"] [data-slot="button"][data-variant="default"]'

/** El botón que presiona F9: el de la ventana abierta o, si no hay, el de la pantalla */
export function mainButton(): HTMLButtonElement | null {
  const front = openDialog() ?? document.querySelector('main')
  return front?.querySelector<HTMLButtonElement>(MAIN_BUTTON) ?? null
}

/** Dos toques seguidos no deben abrir una ventana y confirmarla sin haberla leído */
const CALM_MS = 400
let pressedAt = -CALM_MS

export function pressMain(): void {
  const now = performance.now()
  if (now - pressedAt < CALM_MS) return
  pressedAt = now
  const button = mainButton()
  if (button && !button.matches(':disabled')) button.click()
  else {
    // Todavía no se puede: que se note qué falta y, si se sabe dónde está, ir ahí (MissingFields)
    const missing = (openDialog() ?? document.querySelector('main'))?.querySelector(
      '[data-missing]'
    )
    nudge(missing)
    missing?.querySelector('button')?.click()
  }
}

/** Una sacudida corta: esto es lo que falta, o lo que hay que cerrar primero */
export function nudge(el: Element | null | undefined): void {
  if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  el.animate(
    [0, -6, 6, -4, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
    { duration: 300 }
  )
}

/* ------------------------------ buscador y renglones ------------------------------ */

const SEARCH = 'main input[aria-label^="Buscar"]'

/** Pone el cursor en el buscador de la pantalla. false si no tiene. */
export function focusSearch(): boolean {
  const box = document.querySelector<HTMLInputElement>(SEARCH)
  box?.focus()
  box?.select()
  return !!box
}

/** En qué se para el cursor en un renglón: en él, si se puede abrir, o en sus botones */
function stopsIn(row: Element): HTMLElement[] {
  if (row instanceof HTMLElement && row.hasAttribute('tabindex')) return [row]
  return [...row.querySelectorAll<HTMLElement>('button, a[href]')].filter(
    (el) => !el.matches(':disabled')
  )
}

/** Pasa del buscador al primer resultado. false si no hay, o si todavía vienen en camino. */
function focusFirstRow(): boolean {
  for (const row of document.querySelectorAll('main tbody tr')) {
    const [first] = stopsIn(row)
    if (!first || row.closest('[aria-busy="true"]')) continue
    first.focus()
    return true
  }
  return false
}

/**
 * Flechas en las tablas: ↓ baja del buscador al primer renglón, ↑↓ pasan de uno a otro (arriba
 * del primero está el buscador) y ←→ entre los botones de uno. false si no era para una tabla.
 */
export function moveInTable(key: string): boolean {
  const at = document.activeElement
  if (!(at instanceof HTMLElement)) return false
  if (at.matches(`${SEARCH}:not([role="combobox"])`)) return key === 'ArrowDown' && focusFirstRow()
  const row = at.closest('main tbody tr')
  const stops = row ? stopsIn(row) : []
  const index = stops.indexOf(at)
  if (!row || index < 0) return false

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const beside = stops[index + (key === 'ArrowRight' ? 1 : -1)]
    beside?.focus()
    return !!beside
  }
  const step = key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling'
  for (let next = row[step]; next; next = next[step]) {
    const there = stopsIn(next)
    if (there.length === 0) continue
    there[Math.min(index, there.length - 1)].focus()
    return true
  }
  return key === 'ArrowUp' && focusSearch()
}

/* ------------------------------------- Ctrl+P ------------------------------------- */

let printOpen: (() => void) | null = null

/** Imprime lo que está abierto. false si la pantalla no tiene nada que imprimir. */
export function runPrintKey(): boolean {
  printOpen?.()
  return !!printOpen
}

/** Qué imprime Ctrl+P en esta pantalla, si no es su botón negro (Etiquetas ya lo es). */
export function usePrintKey(print: () => void): void {
  useEffect(() => {
    printOpen = print
    return () => {
      if (printOpen === print) printOpen = null
    }
  })
}
