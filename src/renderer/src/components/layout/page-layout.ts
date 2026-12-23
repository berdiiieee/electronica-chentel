import { cn } from '@/lib/utils'

/**
 * Orillas y ancho de cada pantalla, para que todas se vean igual:
 * - "list": listas con tabla (Notas, Clientes, Productos, Partes), a todo lo ancho
 *   y de todo el alto: la tabla ocupa lo que queda y hace scroll por dentro.
 * - "detail": formularios y fichas (Nueva nota, Detalle, Cliente, Configuración),
 *   centradas y con el mismo ancho entre ellas.
 */
const PAGE_KIND = { list: 'h-full min-h-0 pb-6', detail: 'max-w-6xl' } as const

export function pageClass(width: keyof typeof PAGE_KIND, className?: string): string {
  return cn('mx-auto flex w-full flex-col gap-5 px-8 pt-6 pb-10', PAGE_KIND[width], className)
}

/** Ancho de las pantallas de formulario (también para barras fijas como la de "Guardar nota") */
export const DETAIL_WIDTH = 'max-w-6xl'
