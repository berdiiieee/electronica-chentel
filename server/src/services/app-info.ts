/**
 * Versión del programa y del esquema de la base (la última migración). La PC
 * secundaria las compara con las suyas: si no coinciden, las pantallas se
 * romperían, así que muestra "Actualiza las dos".
 */
let info = { version: 'dev', schema: 'desconocido' }

export function setAppInfo(next: { version: string; schema: string }): void {
  info = next
}

export function getAppInfo(): { version: string; schema: string } {
  return info
}
