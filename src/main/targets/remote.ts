import fs from 'fs'
import path from 'path'
import https from 'https'
import type { ClientRequest } from 'http'
import { EventEmitter } from 'events'
import type { PrincipalLink } from '../config'
import log from '../logger'
import { discoverPrincipals } from '../discovery'
import {
  parseBody,
  type ApiTarget,
  type BridgeRequest,
  type BridgeResponse,
  type ConnectionState
} from './types'
import { createSseParser } from './sse'
import { versionGap } from '../../../server/src/lib/app-version'

const RETRY_MS = 3000
const DISCOVER_EVERY_MS = 30_000
/** Si no llega nada (ni el latido de 20 s) en este tiempo, la conexión se da por muerta */
const SILENCE_MS = 45_000
const REQUEST_TIMEOUT_MS = 45_000

/** Solo se acepta el certificado cuya huella se guardó al enlazar (la IP puede cambiar). */
export function pinnedAgent(link: Pick<PrincipalLink, 'certPem' | 'fingerprint'>): https.Agent {
  return new https.Agent({
    keepAlive: true,
    ca: link.certPem,
    minVersion: 'TLSv1.2',
    checkServerIdentity: (_host, cert) =>
      cert.fingerprint256 === link.fingerprint
        ? undefined
        : new Error(
            'El certificado de la PC principal no coincide con el que se guardó al enlazar.'
          )
  })
}

/**
 * PC secundaria: las peticiones van a la PC principal por la red del local
 * (HTTPS con huella fijada y llave de dispositivo). Si se pierde la conexión,
 * avisa y reintenta cada 3 s; cada 30 s la busca por UDP por si cambió de IP.
 */
export class RemotePrincipalTarget extends EventEmitter implements ApiTarget {
  private state: ConnectionState = { status: 'starting' }
  private agent: https.Agent
  private events: ClientRequest | null = null
  private retryTimer: NodeJS.Timeout | null = null
  private silenceTimer: NodeJS.Timeout | null = null
  private lastDiscover = 0
  private stopped = false

  constructor(
    private link: PrincipalLink,
    private token: string,
    private local: { version: string; schema: string },
    private onHostChange: (host: string, port: number) => void
  ) {
    super()
    this.agent = pinnedAgent(link)
  }

  getState(): ConnectionState {
    return this.state
  }

  private setState(state: ConnectionState): void {
    if (state.status === this.state.status) return
    this.state = state
    if (state.status === 'offline')
      log.warn(`[red] Sin conexión con la PC principal (${this.link.host})`)
    if (state.status === 'ready')
      log.info(`[red] Conectada con la PC principal (${this.link.host})`)
    if (state.status === 'unlinked') log.warn('[red] La PC principal desenlazó esta PC')
    this.emit('state', state)
  }

  start(): void {
    this.stopped = false
    this.connectEvents()
  }

  retry(): void {
    if (this.state.status === 'unlinked') return
    // Ya hay un intento programado (cada 3 s): "Reintentar ahora" lo adelanta
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    this.scheduleReconnect(0)
  }

  async stop(): Promise<void> {
    this.stopped = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    if (this.silenceTimer) clearTimeout(this.silenceTimer)
    this.events?.destroy()
    this.agent.destroy()
  }

  private offline(): void {
    this.setState({ status: 'offline', principalName: this.link.name })
  }

  private resetSilence(): void {
    if (this.silenceTimer) clearTimeout(this.silenceTimer)
    this.silenceTimer = setTimeout(() => {
      log.warn('[red] La PC principal dejó de responder')
      this.events?.destroy()
    }, SILENCE_MS)
  }

  private connectEvents(): void {
    if (this.stopped) return
    this.events?.destroy()
    const req = https.request(
      {
        host: this.link.host,
        port: this.link.port,
        path: '/api/events',
        agent: this.agent,
        timeout: 5000,
        headers: { Authorization: `Bearer ${this.token}`, Accept: 'text/event-stream' }
      },
      (res) => {
        if (res.statusCode === 401) {
          res.resume()
          this.setState({ status: 'unlinked', principalName: this.link.name })
          return
        }
        if (res.statusCode !== 200) {
          res.resume()
          this.offline()
          this.scheduleReconnect(RETRY_MS)
          return
        }
        req.setTimeout(0)
        this.resetSilence()
        void this.checkVersion().then((mismatch) => {
          if (this.events !== req) return
          this.setState(mismatch ?? { status: 'ready' })
        })
        res.on(
          'data',
          createSseParser(
            (event) => this.emit('event', event),
            () => this.resetSilence()
          )
        )
        const lost = (): void => {
          if (this.silenceTimer) clearTimeout(this.silenceTimer)
          if (this.stopped || this.events !== req) return
          this.offline()
          this.scheduleReconnect(RETRY_MS)
        }
        res.on('end', lost)
        res.on('close', lost)
      }
    )
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', (err) => {
      if (this.stopped || this.events !== req) return
      log.debug?.(`[red] ${err.message}`)
      this.offline()
      this.scheduleReconnect(RETRY_MS)
    })
    req.end()
    this.events = req
  }

  /**
   * La secundaria solo trabaja con una principal de la misma versión y el
   * mismo esquema de base; si no, las pantallas mandarían datos que la otra no
   * entiende. Una principal vieja (sin `version` en /health) también cuenta
   * como distinta.
   */
  private async checkVersion(): Promise<ConnectionState | null> {
    const res = await this.request({ method: 'GET', path: '/health' })
    if (!res.ok) return null // si falla la consulta, la conexión de avisos lo notará
    const data = (res.data ?? {}) as { version?: string; schema?: string }
    const principal = { version: data.version ?? 'anterior', schema: data.schema ?? 'anterior' }
    if (principal.version === this.local.version && principal.schema === this.local.schema)
      return null
    log.warn(
      `[red] Versión distinta: principal ${principal.version}/${principal.schema}, esta PC ${this.local.version}/${this.local.schema}`
    )
    return {
      status: 'mismatch',
      principalName: this.link.name,
      principal,
      local: this.local,
      gap: versionGap(this.local, principal)
    }
  }

  private scheduleReconnect(delay: number): void {
    if (this.stopped || this.retryTimer || this.state.status === 'unlinked') return
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      void this.maybeRediscover().finally(() => this.connectEvents())
    }, delay)
  }

  /** Si la principal cambió de IP, se busca en la red y solo se acepta la misma huella. */
  private async maybeRediscover(): Promise<void> {
    if (this.state.status !== 'offline' || Date.now() - this.lastDiscover < DISCOVER_EVERY_MS)
      return
    this.lastDiscover = Date.now()
    try {
      const found = (await discoverPrincipals()).find(
        (p) => p.fingerprint === this.link.fingerprint
      )
      if (found && (found.host !== this.link.host || found.port !== this.link.port)) {
        log.info(`[red] La PC principal cambió de dirección: ${found.host}:${found.port}`)
        this.link = { ...this.link, host: found.host, port: found.port }
        this.onHostChange(found.host, found.port)
      }
    } catch (err) {
      log.warn('[red] Búsqueda en red falló:', err instanceof Error ? err.message : err)
    }
  }

  /**
   * Baja un archivo (por ejemplo el respaldo) a `folder`. Si `exists(nombre)`
   * dice que ya está, no lo vuelve a bajar. Devuelve null si no hay nada (404).
   */
  download(
    apiPath: string,
    folder: string,
    exists: (name: string) => boolean
  ): Promise<{ name: string; size: number; downloaded: boolean } | null> {
    return new Promise((resolve, reject) => {
      const r = https.request(
        {
          host: this.link.host,
          port: this.link.port,
          path: `/api${apiPath}`,
          method: 'GET',
          agent: this.agent,
          timeout: 120_000,
          headers: { Authorization: `Bearer ${this.token}` }
        },
        (res) => {
          if (res.statusCode === 404) {
            res.resume()
            return resolve(null)
          }
          const name = String(res.headers['x-backup-name'] ?? '')
          if (res.statusCode !== 200 || !/^chentel-[\w-]+\.chbk$/.test(name)) {
            res.resume()
            return reject(new Error(`Respuesta ${res.statusCode}`))
          }
          if (exists(name)) {
            res.destroy()
            return resolve({ name, size: 0, downloaded: false })
          }
          const dest = path.join(folder, name)
          const tmp = `${dest}.tmp`
          const out = fs.createWriteStream(tmp)
          let size = 0
          res.on('data', (d: Buffer) => (size += d.length))
          res.pipe(out)
          out.on('finish', () => {
            fs.renameSync(tmp, dest)
            resolve({ name, size, downloaded: true })
          })
          const fail = (err: Error): void => {
            fs.rmSync(tmp, { force: true })
            reject(err)
          }
          res.on('error', fail)
          out.on('error', fail)
        }
      )
      r.on('timeout', () => r.destroy(new Error('timeout')))
      r.on('error', reject)
      r.end()
    })
  }

  request(req: BridgeRequest): Promise<BridgeResponse> {
    if (this.state.status === 'unlinked') {
      return Promise.resolve({
        ok: false,
        status: 401,
        data: { error: 'Esta PC fue desenlazada de la PC principal.', code: 'DEVICE_NOT_LINKED' }
      })
    }
    const offlineResponse = (): BridgeResponse => ({
      ok: false,
      status: 0,
      data: {
        error: `Sin conexión con la PC principal (${this.link.name}). Revisa que esté prendida; se reconecta sola.`
      }
    })
    return new Promise((resolve) => {
      const body = req.body !== undefined ? Buffer.from(req.body) : undefined
      const r = https.request(
        {
          host: this.link.host,
          port: this.link.port,
          path: `/api${req.path}`,
          method: req.method,
          agent: this.agent,
          timeout: REQUEST_TIMEOUT_MS,
          headers: {
            Authorization: `Bearer ${this.token}`,
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {})
          }
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on('data', (d: Buffer) => chunks.push(d))
          res.on('end', () => {
            const status = res.statusCode ?? 0
            const data = parseBody(Buffer.concat(chunks).toString('utf8'))
            if (status === 401) this.setState({ status: 'unlinked', principalName: this.link.name })
            resolve({ ok: status >= 200 && status < 300, status, data })
          })
          res.on('error', () => resolve(offlineResponse()))
        }
      )
      r.on('timeout', () => r.destroy(new Error('timeout')))
      r.on('error', (err) => {
        log.warn(`[bridge] ${req.method} ${req.path} falló:`, err.message)
        // La conexión de avisos se dará cuenta y mostrará el aviso; aquí solo se acelera
        this.events?.destroy()
        resolve(offlineResponse())
      })
      r.end(body)
    })
  }
}
