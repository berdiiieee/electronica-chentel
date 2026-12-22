/** ¿Los 5 caracteres escritos son el último grupo del código? (perdona O/0, I/L/1, espacios) */
export function matchesLastGroup(code: string | null, typed: string): boolean {
  const last = code?.split('-').pop() ?? ''
  if (!last) return false
  return typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1') === last
}
