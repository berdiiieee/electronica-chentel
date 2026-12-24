import { useEffect, useRef, type ReactElement } from 'react'
import { ListX } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Qué opción es y dónde se le dio clic derecho */
export interface RemoveAt {
  name: string
  x: number
  y: number
}

/** Espacio entre el menú y la orilla de la ventana */
const EDGE = 8

/**
 * Menú de clic derecho de una opción: "Quitar “JVC 60” de la lista". Flota encima de todo
 * (también dentro de una ventana) sin quitarle el cursor al campo, así la lista sigue abierta.
 */
export function RemoveMenu({
  at,
  onRemove,
  onClose
}: Readonly<{ at: RemoveAt; onRemove: () => void; onClose: () => void }>): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  // Lo último que se pidió, para no volver a poner los avisos de abajo en cada dibujo
  const actions = useRef({ onRemove, onClose })
  useEffect(() => {
    actions.current = { onRemove, onClose }
  })

  useEffect(() => {
    const menu = box.current
    if (!menu) return
    if (!menu.matches(':popover-open')) menu.showPopover()
    const { width, height } = menu.getBoundingClientRect()
    menu.style.left = `${Math.max(EDGE, Math.min(at.x, window.innerWidth - width - EDGE))}px`
    menu.style.top = `${Math.max(EDGE, Math.min(at.y, window.innerHeight - height - EDGE))}px`
  }, [at])

  // Cualquier otra cosa lo cierra. Van primero (capture) para que Esc cierre solo este menú,
  // y no también la lista o la ventana donde está
  useEffect(() => {
    const close = (): void => actions.current.onClose()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
      }
      if (e.key === 'Enter') actions.current.onRemove()
      close()
    }
    const onPointer = (e: PointerEvent): void => {
      if (!(e.target instanceof Node && box.current?.contains(e.target))) close()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
    }
  }, [])

  return (
    <div
      ref={box}
      popover="manual"
      role="menu"
      aria-label={at.name}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-auto m-0 max-w-[26rem] rounded-xl border border-black/10 bg-popover p-1 text-foreground shadow-lg"
    >
      <button
        type="button"
        role="menuitem"
        // El cursor se queda en el campo
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          onRemove()
          onClose()
        }}
        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-base hover:bg-accent"
      >
        <ListX className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="line-clamp-2">
          Quitar <span className="font-semibold">“{at.name}”</span> de la lista
        </span>
      </button>
    </div>
  )
}

/** Escribieron algo que se había quitado: se puede usar igual, o regresarlo de una vez. */
export function RemovedHint({
  name,
  onRestore
}: Readonly<{ name: string; onRestore: () => void }>): ReactElement {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 text-base text-muted-foreground">
      <span>“{name}” se quitó de la lista, pero aquí sí se puede usar.</span>
      <Button type="button" variant="outline" size="sm" onClick={onRestore}>
        Volver a sugerirlo
      </Button>
    </div>
  )
}
