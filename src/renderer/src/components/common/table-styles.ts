/**
 * Estilos de las tablas (Notas, Clientes, Productos, Partes): las mismas orillas,
 * encabezado, alto de renglón y letra en todas.
 */
export const TABLE_WRAP = 'overflow-hidden rounded-xl border border-border bg-card'
export const TABLE = 'w-full table-fixed border-collapse text-base'
/** Se queda arriba al hacer scroll (la raya de abajo va en cada celda para que no se pierda) */
export const THEAD = 'sticky top-0 z-10 bg-secondary'
export const TH =
  'px-3 py-2.5 text-left text-sm font-bold whitespace-nowrap text-muted-foreground shadow-[inset_0_-1px_0_var(--color-border)]'
export const TD = 'px-3 py-2 align-middle'
export const ROW = 'border-b border-border last:border-b-0'
/** Renglón que abre algo con clic o Enter */
export const ROW_LINK = `${ROW} cursor-pointer transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none`
