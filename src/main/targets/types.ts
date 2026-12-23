import type { EventEmitter } from 'events'

export interface BridgeRequest {
  method: string
  path: string
  body?: string
}
export interface BridgeResponse {
  ok: boolean
  status: number
  data: unknown
}

/** Lo que la pantalla necesita saber de la conexión con los datos. */
export type ConnectionState =
  /** Esta PC todavía no se configura (asistente inicial) */
  | { status: 'setup' }
  | { status: 'starting' }
  | { status: 'ready' }
  /** El servidor propio no pudo arrancar (PC principal) */
  | { status: 'failed'; error?: string }
  /** No se alcanza a la PC principal (PC secundaria): avisar y esperar */
  | { status: 'offline'; principalName: string }
  /** La principal desenlazó esta PC */
  | { status: 'unlinked'; principalName: string }
  /** La principal tiene otra versión del programa: hay que actualizar las dos */
  | {
      status: 'mismatch'
      principalName: string
      principal: { version: string; schema: string }
      local: { version: string; schema: string }
      /** 'behind': se actualiza esta PC · 'ahead': se actualiza la principal */
      gap: 'behind' | 'ahead' | 'unknown'
    }

/** Aviso en vivo del servidor (ver server/src/services/events.ts) */
export interface ServerEvent {
  type: string
  [key: string]: unknown
}

/**
 * A dónde van las peticiones de la pantalla: al servidor propio (principal) o
 * a la PC principal por la red (secundaria). Emite 'state' y 'event'.
 */
export interface ApiTarget extends EventEmitter {
  request(req: BridgeRequest): Promise<BridgeResponse>
  getState(): ConnectionState
  start(): void
  stop(): Promise<void>
  retry(): void
}

export const NO_CONNECTION =
  'No hay conexión con el sistema. Cierra y vuelve a abrir el programa; si sigue igual, avisa al encargado.'

export function parseBody(text: string): unknown {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { error: 'Respuesta inválida del sistema' }
  }
}
