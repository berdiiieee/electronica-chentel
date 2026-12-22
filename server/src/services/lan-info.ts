/**
 * Datos del canal de red de la PC principal, que el servidor recibe del proceso
 * principal de Electron al arrancar (ver server/src/lan.ts).
 */
let info: { fingerprint: string; port: number } | null = null

export function setLanInfo(next: { fingerprint: string; port: number } | null): void {
  info = next
}

export function getLanInfo(): { fingerprint: string; port: number } | null {
  return info
}
