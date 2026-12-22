import type { ServerEvent } from './types'

/**
 * Lee un flujo de Server-Sent Events por pedazos. Llama `onEvent` con cada
 * `data:` (JSON) y `onActivity` con cualquier dato, incluido el latido.
 */
export function createSseParser(
  onEvent: (event: ServerEvent) => void,
  onActivity: () => void
): (chunk: Buffer | string) => void {
  let buffer = ''
  return (chunk) => {
    onActivity()
    buffer += chunk.toString()
    let idx: number
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      const data = block
        .split('\n')
        .filter((l) => l.startsWith('data: '))
        .map((l) => l.slice(6))
        .join('\n')
      if (!data) continue
      try {
        onEvent(JSON.parse(data) as ServerEvent)
      } catch {
        // aviso dañado: se ignora
      }
    }
  }
}
