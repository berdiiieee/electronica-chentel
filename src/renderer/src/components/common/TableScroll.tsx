import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { TABLE_WRAP } from './table-styles'

/**
 * Caja de tabla con alto fijo y su propio scroll (el encabezado se queda arriba).
 * Si hay más renglones, se traen solos al acercarse al final: ya no hay botón
 * "Cargar más". Se usa en todas las tablas del programa. Dale un `key` distinto por
 * pestaña o búsqueda para que cada una empiece arriba.
 */
export function TableScroll({
  children,
  rows,
  hasMore = false,
  loadingMore = false,
  busy = false,
  onEndReached,
  className
}: Readonly<{
  children: ReactNode
  /** Cuántos renglones hay: al cambiar se revisa otra vez si ya se llegó al final */
  rows: number
  hasMore?: boolean
  loadingMore?: boolean
  /** Lo que se ve todavía es de la búsqueda anterior: ↓ no baja a esos renglones */
  busy?: boolean
  onEndReached?: () => void
  className?: string
}>): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const onEnd = useRef(onEndReached)

  useEffect(() => {
    onEnd.current = onEndReached
  }, [onEndReached])

  useEffect(() => {
    if (!hasMore || !box.current || !end.current) return
    // Avisa un poco antes de llegar al final, para que no se note la espera
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onEnd.current?.()
      },
      { root: box.current, rootMargin: '0px 0px 400px 0px' }
    )
    io.observe(end.current)
    return () => io.disconnect()
  }, [hasMore, rows])

  return (
    // scroll-pt: al subir con ↑, el renglón no queda detrás del encabezado
    <div
      ref={box}
      aria-busy={busy}
      className={cn(TABLE_WRAP, 'relative min-h-0 scroll-pt-11 overflow-auto', className)}
    >
      {children}
      <div ref={end} aria-hidden className="h-px" />
      {hasMore && (
        <p className="flex items-center justify-center gap-2 py-3 text-base text-muted-foreground">
          {loadingMore && <Loader2 className="size-5 animate-spin" aria-hidden />}
          {loadingMore ? 'Cargando más…' : 'Baja para ver más'}
        </p>
      )}
    </div>
  )
}
