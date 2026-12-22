import http from 'http'
import { EventEmitter } from 'events'
import type { ServerManager, ServerState } from '../server-process'
import log from '../logger'
import {
  NO_CONNECTION,
  parseBody,
  type ApiTarget,
  type BridgeRequest,
  type BridgeResponse,
  type ConnectionState
} from './types'
import { createSseParser } from './sse'

/**
 * PC principal: las peticiones van al servidor propio (127.0.0.1, llave de
 * sesión). Cuando el servidor está listo se le pide abrir el canal de red.
 */
export class LocalServerTarget extends EventEmitter implements ApiTarget {
  private events: http.ClientRequest | null = null
  private eventsTimer: NodeJS.Timeout | null = null
  private stopped = false

  constructor(
    private server: ServerManager,
    private onReady: (server: ServerManager) => void
  ) {
    super()
    server.on('state', (s: ServerState) => {
      this.emit('state', this.getState())
      if (s.status === 'ready' && s.port) {
        this.onReady(server)
        this.connectEvents(s.port)
      }
    })
  }

  getState(): ConnectionState {
    const s = this.server.getState()
    if (s.status === 'ready') return { status: 'ready' }
    if (s.status === 'failed') return { status: 'failed', error: s.error }
    return { status: 'starting' }
  }

  start(): void {
    this.stopped = false
    this.server.start()
  }

  retry(): void {
    this.server.retry()
  }

  async stop(): Promise<void> {
    this.stopped = true
    if (this.eventsTimer) clearTimeout(this.eventsTimer)
    this.events?.destroy()
    await this.server.stop()
  }

  private connectEvents(port: number): void {
    this.events?.destroy()
    const req = http.get(
      {
        host: '127.0.0.1',
        port,
        path: '/api/events',
        headers: { Authorization: `Bearer ${this.server.token}`, Accept: 'text/event-stream' }
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          return
        }
        res.on(
          'data',
          createSseParser(
            (event) => this.emit('event', event),
            () => undefined
          )
        )
        res.on('end', () => this.retryEvents())
      }
    )
    req.on('error', () => this.retryEvents())
    this.events = req
  }

  private retryEvents(): void {
    if (this.stopped || this.eventsTimer) return
    this.eventsTimer = setTimeout(() => {
      this.eventsTimer = null
      const s = this.server.getState()
      if (!this.stopped && s.status === 'ready' && s.port) this.connectEvents(s.port)
    }, 1000)
  }

  async request(req: BridgeRequest): Promise<BridgeResponse> {
    let port: number
    try {
      port = await this.server.waitReady()
    } catch (err) {
      return {
        ok: false,
        status: 503,
        data: { error: err instanceof Error && err.message ? err.message : NO_CONNECTION }
      }
    }

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api${req.path}`, {
        method: req.method,
        headers: {
          Authorization: `Bearer ${this.server.token}`,
          Accept: 'application/json',
          ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {})
        },
        body: req.body,
        signal: AbortSignal.timeout(45_000)
      })
      return { ok: res.ok, status: res.status, data: parseBody(await res.text()) }
    } catch (err) {
      log.warn(
        `[bridge] ${req.method} ${req.path} falló:`,
        err instanceof Error ? err.message : err
      )
      const timeout = err instanceof Error && err.name === 'TimeoutError'
      return {
        ok: false,
        status: 0,
        data: {
          error: timeout
            ? 'El sistema tardó demasiado en responder. Intenta de nuevo.'
            : NO_CONNECTION
        }
      }
    }
  }
}
