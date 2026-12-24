import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  HELP_KEY,
  MAIN_KEY,
  SECTIONS,
  focusSearch,
  mainButton,
  moveInTable,
  nudge,
  openDialog,
  pressMain,
  runPrintKey
} from '@/lib/shortcuts'

const ARROWS = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']

/** El campo donde se apretó la tecla (aunque la tecla ya lo haya cerrado) */
const isField = (el: EventTarget | null): boolean =>
  el instanceof Element && el.matches('input:not([type="checkbox"]), textarea, select')

/** Sin conexión con la PC principal (todo está apagado) o con un menú "Más" abierto */
const isBusy = (): boolean =>
  !!document.querySelector('fieldset[data-offline="true"], [data-radix-popper-content-wrapper]')

/** El menú de la izquierda abierto encima: Esc es para cerrarlo (use-nav-mode.ts) */
const isNavOpen = (): boolean => !!document.querySelector('[data-nav-overlay]')

/** Escucha los atajos de teclado en todo el programa (la lista está en lib/shortcuts.ts). */
export function useShortcuts(toggleHelp: () => void): void {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    /** Qué hace esa tecla ahorita, o null si no es un atajo */
    function actionOf(e: KeyboardEvent): (() => void) | null {
      const dialog = openDialog()
      // Con una ventana abierta no se cambia de pantalla: se perdería lo que se está haciendo
      const unlessDialog = (action: () => void): (() => void) =>
        dialog ? () => nudge(dialog) : action

      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        if (e.key === HELP_KEY) return toggleHelp
        if (e.key === MAIN_KEY) return pressMain
        const section = SECTIONS.find((s) => s.key === e.key)
        if (section)
          return unlessDialog(() => {
            // Si ya está ahí, la misma tecla pone el cursor en el buscador
            if (section.to !== pathname || !focusSearch()) void navigate(section.to)
          })
        // En un campo, Esc es del campo (borra la búsqueda, cierra la lista)
        if (e.key === 'Escape' && !dialog && !isField(e.target) && !isNavOpen())
          return () => document.querySelector<HTMLElement>('[data-back-key]')?.click()
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.key === 'Enter') return pressMain
        const letter = e.key.toLowerCase()
        if (letter === 'f')
          return unlessDialog(() => {
            if (!focusSearch()) void navigate('/notes')
          })
        if (letter === 'p')
          return () => {
            if (mainButton()?.dataset.mainKey === 'print') pressMain()
            else if (dialog) nudge(dialog)
            else if (!runPrintKey()) void navigate('/labels')
          }
      }
      return null
    }

    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || isBusy()) return
      if (ARROWS.includes(e.key)) {
        const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
        if (plain && !openDialog() && moveInTable(e.key)) e.preventDefault()
        return
      }
      const action = actionOf(e)
      if (!action) return
      e.preventDefault()
      // Dejar la tecla apretada no la repite
      if (!e.repeat) action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, pathname, toggleHelp])
}
