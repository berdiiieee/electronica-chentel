/** Nombre de la PC principal (por ejemplo "Taller"); lo fija main al arrancar el servidor. */
let principalName = 'PC principal'

export function setPrincipalName(name: string): void {
  if (name.trim()) principalName = name.trim()
}

export function getPrincipalName(): string {
  return principalName
}
