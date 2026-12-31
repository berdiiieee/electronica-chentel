import * as React from 'react'
import { XIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { nudge } from '@/lib/shortcuts'

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 z-50 bg-black/30 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
        className
      )}
      {...props}
    />
  )
}

const FIELDS = 'input:not([type="checkbox"]):not([type="radio"]), textarea'
type Field = HTMLInputElement | HTMLTextAreaElement

/** Si se escribió algo en los campos de una ventana (lo que traían al abrirla no cuenta) */
function useTyped(): {
  content: React.RefObject<HTMLDivElement | null>
  attach: (el: HTMLDivElement | null) => (() => void) | undefined
  remember: () => void
  typed: () => boolean
} {
  const content = React.useRef<HTMLDivElement>(null)
  const [before] = React.useState(() => new Map<Field, string>())
  const remember = React.useCallback((): void => {
    for (const el of content.current?.querySelectorAll<Field>(FIELDS) ?? [])
      if (!before.has(el)) before.set(el, el.value)
  }, [before])
  React.useEffect(remember, [remember])
  const typed = (): boolean => [...before].some(([el, value]) => el.value !== value)
  const attach = React.useCallback((el: HTMLDivElement | null) => {
    content.current = el
    return el ? markTall(el) : undefined
  }, [])
  return { content, attach, remember, typed }
}

/**
 * Marca con `data-tall` la ventana que no cabe en la pantalla (letra Muy grande, laptop chica): se
 * recorre por dentro y sus botones quedan siempre a la vista. Solo esas, porque recorrerse corta
 * las listas de sugerencias que se salen de una ventana chica.
 */
function markTall(el: HTMLElement): () => void {
  const check = (): void => {
    const tall = el.hasAttribute('data-tall')
      ? el.scrollHeight > el.clientHeight
      : el.offsetHeight > window.innerHeight - 32
    el.toggleAttribute('data-tall', tall)
  }
  const sizes = new ResizeObserver(check)
  const watch = (): void => {
    for (const child of el.children) sizes.observe(child)
  }
  const children = new MutationObserver(watch)
  watch()
  check()
  children.observe(el, { childList: true })
  window.addEventListener('resize', check)
  return () => {
    sizes.disconnect()
    children.disconnect()
    window.removeEventListener('resize', check)
  }
}

/**
 * Ventana. Lo que ya se escribió no se pierde por un clic afuera ni por un Esc de más: afuera no
 * cierra si hay algo que llenar, y Esc y la × preguntan primero. "Cancelar" cierra sin preguntar.
 */
function DialogContent({
  className,
  children,
  showCloseButton = true,
  onEscapeKeyDown,
  onInteractOutside,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const { content, attach, remember, typed } = useTyped()
  const closeRef = React.useRef<HTMLButtonElement>(null)
  const keepRef = React.useRef<HTMLButtonElement>(null)
  const [asking, setAsking] = React.useState(false)
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        ref={attach}
        onFocusCapture={remember}
        className={cn(
          'fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl border border-black/10 bg-card p-6 shadow-xl duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-tall:flex data-tall:max-h-[calc(100dvh-2rem)] data-tall:scroll-pb-28 data-tall:flex-col data-tall:overflow-y-auto data-tall:*:shrink-0 sm:max-w-lg',
          className
        )}
        // Con una lista de sugerencias abierta, Esc cierra solo la lista: cerrar todo borraba
        // lo que ya se había escrito
        onEscapeKeyDown={(e) => {
          const at = e.target
          if (at instanceof Element && at.matches('[role="combobox"][aria-expanded="true"]'))
            e.preventDefault()
          onEscapeKeyDown?.(e)
          if (e.defaultPrevented || !typed()) return
          e.preventDefault()
          setAsking(true)
        }}
        // Los avisos salen encima de la ventana: tocar "Deshacer" o cerrar uno no es hacer clic
        // afuera (cerraba la ventana y borraba lo escrito)
        onInteractOutside={(e) => {
          if (e.target instanceof Element && e.target.closest('[data-toaster]')) e.preventDefault()
          onInteractOutside?.(e)
          if (e.defaultPrevented || !content.current?.querySelector(FIELDS)) return
          e.preventDefault()
          nudge(content.current)
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            onClick={(e) => {
              if (!typed()) return
              e.preventDefault()
              setAsking(true)
            }}
            className="absolute top-3 right-3 flex size-10 cursor-pointer items-center justify-center rounded-lg opacity-70 hover:bg-accent ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon className="size-5" />
            <span className="sr-only">Cerrar</span>
          </DialogPrimitive.Close>
        )}
        <DialogPrimitive.Close ref={closeRef} hidden tabIndex={-1} aria-hidden />
        {asking && (
          <Dialog open onOpenChange={(open) => !open && setAsking(false)}>
            <DialogContent
              className="sm:max-w-md"
              // El cursor empieza en lo que no pierde nada (con autoFocus, la ventana de abajo se
              // lo quitaba y Enter cerraba)
              onOpenAutoFocus={(e) => {
                e.preventDefault()
                keepRef.current?.focus()
              }}
            >
              <DialogHeader>
                <DialogTitle className="text-xl">¿Cerrar y perder lo escrito?</DialogTitle>
                <DialogDescription className="text-base">
                  Lo que escribiste en esta ventana no se ha guardado.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" size="lg" onClick={() => closeRef.current?.click()}>
                  Cerrar
                </Button>
                <Button size="lg" ref={keepRef} onClick={() => setAsking(false)}>
                  Seguir escribiendo
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-2 text-center sm:text-left', className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        '-mx-6 -mb-6 mt-2 flex flex-col-reverse gap-3 rounded-b-xl border-t border-border bg-background px-6 py-5 in-[[data-tall]]:sticky in-[[data-tall]]:-bottom-6 in-[[data-tall]]:z-10 sm:flex-row sm:justify-end',
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('font-display pr-8 text-lg leading-tight font-semibold', className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger
}
