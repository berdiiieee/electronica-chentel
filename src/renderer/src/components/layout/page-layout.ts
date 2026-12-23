import { cn } from '@/lib/utils'

/**
 * Orillas y ancho de cada pantalla, para que todas se vean igual:
 * - "list": listas con tabla (Notas, Clientes, Productos, Partes), a todo lo ancho
 *   y de todo el alto: la tabla ocupa lo que queda y hace scroll por dentro.
 * - "detail": formularios y fichas (Nueva nota, Detalle, Cliente, Configuración), con un
 *   ancho máximo para que en pantallas grandes no se estiren de más.
 * Todas empiezan en la misma orilla izquierda, justo debajo del título del encabezado
 * (como en Windows 11): al pasar de una lista a una ficha nada brinca de lugar.
 */
const DETAIL_MAX = 'max-w-[96rem]'
const PAGE_KIND = { list: 'h-full min-h-0 pb-6', detail: DETAIL_MAX } as const

export function pageClass(width: keyof typeof PAGE_KIND, className?: string): string {
  return cn('flex w-full flex-col gap-5 px-8 pt-3 pb-10', PAGE_KIND[width], className)
}

/** Ancho de las pantallas de formulario (también para barras fijas como la de "Guardar nota") */
export const DETAIL_WIDTH = DETAIL_MAX
