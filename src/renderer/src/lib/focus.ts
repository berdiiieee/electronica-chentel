/** Pone el cursor en ese campo. false si no está en la pantalla. */
export function focusField(id: string): boolean {
  const el = document.getElementById(id)
  el?.focus()
  return !!el
}

/** En unas opciones (ChoiceChips), el cursor va a la elegida o, si no hay, a la primera */
export function focusChoice(id: string): void {
  const group = document.getElementById(id)
  const chosen = group?.querySelector<HTMLElement>('[aria-checked="true"]')
  ;(chosen ?? group?.querySelector<HTMLElement>('[role="radio"]'))?.focus()
}

/**
 * Enter en un grupo de campos sueltos pasa al siguiente; en el último, a lo que sigue. false si
 * ya no hay otro.
 */
export function focusNextInput(group: HTMLElement, from: EventTarget): boolean {
  const all = [...group.querySelectorAll<HTMLInputElement>('input:not(:disabled)')]
  const next = all[all.findIndex((el) => el === from) + 1]
  next?.focus()
  return !!next
}
