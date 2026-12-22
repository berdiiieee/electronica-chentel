import os from 'os'
import { EventEmitter } from 'events'
import type { AppPaths } from './paths'
import { prismaEngineEnv } from './paths'
import { readConfig, readSecret, writeConfig, writeSecret, type AppConfig } from './config'
import { ensureCertificate, type TlsMaterial } from './tls'
import { ServerManager } from './server-process'
import { LocalServerTarget } from './targets/local'
import { RemotePrincipalTarget } from './targets/remote'
import type { ApiTarget, BridgeRequest, BridgeResponse, ConnectionState } from './targets/types'
import { discoverPrincipals, DISCOVERY_PORT, type FoundPrincipal } from './discovery'
import { pairWithPrincipal } from './pairing'
import log from './logger'

export const LAN_PORT = Number(process.env.CHENTEL_LAN_PORT) || 47800

export interface AppInfo {
  mode: 'principal' | 'secundaria' | null
  deviceName: string | null
  principal: { name: string; host: string } | null
  /** Solo principal: si la red está abierta, o por qué no */
  lan: { ready: boolean; port: number; error?: string } | null
  /** Solo principal: sus direcciones en la red del local (para escribirlas a mano) */
  addresses: string[]
}

function localAddresses(): string[] {
  const out: string[] = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address)
  }
  return out
}

/**
 * Decide qué hace esta PC según config.json:
 * - principal: arranca el servidor propio (base, WhatsApp) y abre el canal de red.
 * - secundaria: no tiene base; todo va a la PC principal por la red.
 * - sin configurar: la pantalla muestra el asistente inicial.
 * Emite 'state' (ConnectionState), 'event' (avisos del servidor) e 'info' (AppInfo).
 */
export class AppController extends EventEmitter {
  private config: AppConfig
  private target: ApiTarget | null = null
  private tls: TlsMaterial | null = null
  private lan: AppInfo['lan'] = null

  constructor(private paths: AppPaths) {
    super()
    this.config = readConfig(paths.configPath)
  }

  info(): AppInfo {
    return {
      mode: this.config.mode ?? null,
      deviceName: this.config.deviceName ?? null,
      principal: this.config.principal
        ? { name: this.config.principal.name, host: this.config.principal.host }
        : null,
      lan: this.lan,
      addresses: this.config.mode === 'principal' ? localAddresses() : []
    }
  }

  state(): ConnectionState {
    return this.target?.getState() ?? { status: 'setup' }
  }

  start(): void {
    if (this.config.mode === 'principal') this.startPrincipal()
    else if (this.config.mode === 'secundaria') this.startSecondary()
    else this.emit('state', this.state())
  }

  async stop(): Promise<void> {
    await this.target?.stop()
  }

  isRunning(): boolean {
    return this.target !== null
  }

  retry(): void {
    this.target?.retry()
  }

  request(req: BridgeRequest): Promise<BridgeResponse> {
    if (!this.target) {
      return Promise.resolve({
        ok: false,
        status: 503,
        data: { error: 'Esta PC todavía no está configurada.' }
      })
    }
    return this.target.request(req)
  }

  private attach(target: ApiTarget): void {
    this.target = target
    target.on('state', (s: ConnectionState) => this.emit('state', s))
    target.on('event', (e) => this.emit('event', e))
    target.start()
    this.emit('state', target.getState())
    this.emit('info', this.info())
  }

  /* ----------------------------- principal ----------------------------- */

  private startPrincipal(): void {
    const server = new ServerManager(this.paths.serverEntry, {
      CHENTEL_DATA_DIR: this.paths.dataDir,
      CHENTEL_DB_PATH: this.paths.dbPath,
      CHENTEL_MIGRATIONS_DIR: this.paths.migrationsDir,
      CHENTEL_RESOURCES_DIR: this.paths.resourcesDir,
      CHENTEL_HOST: '127.0.0.1',
      CHENTEL_PORT: '0',
      ...(this.config.deviceName ? { CHENTEL_DEVICE_NAME: this.config.deviceName } : {}),
      ...prismaEngineEnv()
    })
    server.on('lan', (msg: { type: string; port?: number; message?: string }) => {
      this.lan =
        msg.type === 'lan-ready'
          ? { ready: true, port: msg.port ?? LAN_PORT }
          : { ready: false, port: LAN_PORT, error: describeLanError(msg.message) }
      if (!this.lan.ready) log.error(`[lan] ${msg.message}`)
      this.emit('info', this.info())
    })
    this.attach(new LocalServerTarget(server, (s) => void this.openLan(s)))
  }

  /** Cada vez que el servidor arranca (o se reinicia) se le pasa el certificado. */
  private async openLan(server: ServerManager): Promise<void> {
    try {
      this.tls ??= await ensureCertificate(this.paths.dataDir)
      server.postMessage({
        type: 'lan',
        cert: this.tls.cert,
        key: this.tls.key,
        port: LAN_PORT,
        discoveryPort: DISCOVERY_PORT
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      log.error('[lan] No se pudo preparar el certificado:', message)
      this.lan = { ready: false, port: LAN_PORT, error: message }
      this.emit('info', this.info())
    }
  }

  /** Asistente: "Esta es la PC principal". Arranca el servidor y espera a que esté listo. */
  async setupPrincipal(deviceName: string): Promise<void> {
    if (this.config.mode) throw new Error('Esta PC ya está configurada.')
    this.config = { mode: 'principal', deviceName: cleanName(deviceName, 'Taller') }
    writeConfig(this.paths.configPath, this.config)
    log.info(`[app] Configurada como PC principal "${this.config.deviceName}"`)
    this.startPrincipal()
    await waitForState(this, (s) => s.status === 'ready' || s.status === 'failed')
  }

  /* ----------------------------- secundaria ---------------------------- */

  private startSecondary(): void {
    const link = this.config.principal
    let token: string | null = null
    try {
      token = readSecret(this.paths.dataDir, 'deviceToken')
    } catch (err) {
      log.error('[app] No se pudo leer la llave de esta PC:', err)
    }
    if (!link || !token) {
      log.warn('[app] Falta el enlace con la PC principal; se vuelve al asistente')
      this.config = { deviceName: this.config.deviceName }
      writeConfig(this.paths.configPath, this.config)
      this.emit('state', this.state())
      this.emit('info', this.info())
      return
    }
    this.attach(
      new RemotePrincipalTarget(link, token, (host, port) => {
        if (!this.config.principal) return
        this.config.principal = { ...this.config.principal, host, port }
        writeConfig(this.paths.configPath, this.config)
        this.emit('info', this.info())
      })
    )
  }

  discover(): Promise<FoundPrincipal[]> {
    return discoverPrincipals()
  }

  /** Asistente: "Esta PC se conecta a la principal". */
  async pair(opts: {
    host: string
    port?: number
    code: string
    deviceName: string
    fingerprint?: string
  }): Promise<void> {
    if (this.config.mode) throw new Error('Esta PC ya está configurada.')
    const host = opts.host.trim()
    if (!/^[\w.-]+$/.test(host))
      throw new Error('Escribe la dirección de la PC principal, por ejemplo 192.168.1.20.')
    const port = opts.port ?? LAN_PORT
    const deviceName = cleanName(opts.deviceName, 'Mostrador')
    const result = await pairWithPrincipal({
      host,
      port,
      code: opts.code,
      deviceName,
      expectedFingerprint: opts.fingerprint
    })
    writeSecret(this.paths.dataDir, 'deviceToken', result.token)
    this.config = {
      mode: 'secundaria',
      deviceName,
      principal: {
        host,
        port,
        fingerprint: result.fingerprint,
        certPem: result.certPem,
        name: result.principalName
      }
    }
    writeConfig(this.paths.configPath, this.config)
    log.info(`[app] Enlazada con la PC principal "${result.principalName}" (${host}:${port})`)
    this.startSecondary()
  }

  /**
   * Desenlazar ESTA PC (secundaria). Con conexión pide el PIN (lo revisa la
   * principal) y avisa a la principal; sin conexión o ya desenlazada, se permite
   * para poder enlazarla de nuevo.
   */
  async unlinkSelf(): Promise<{ ok: true } | { ok: false; error: string; code?: string }> {
    if (this.config.mode !== 'secundaria' || !this.target) {
      return { ok: false, error: 'Esta PC no está enlazada.' }
    }
    if (this.target.getState().status === 'ready') {
      const check = await this.target.request({ method: 'POST', path: '/admin/check' })
      if (!check.ok) {
        const data = check.data as { error?: string; code?: string } | null
        return {
          ok: false,
          error: data?.error ?? 'Se necesita el PIN del encargado.',
          code: data?.code
        }
      }
      const list = await this.target.request({ method: 'GET', path: '/devices' })
      const currentId = (list.data as { currentId?: string } | null)?.currentId
      if (currentId) await this.target.request({ method: 'DELETE', path: `/devices/${currentId}` })
    }
    await this.target.stop()
    this.target = null
    writeSecret(this.paths.dataDir, 'deviceToken', null)
    this.config = { deviceName: this.config.deviceName }
    writeConfig(this.paths.configPath, this.config)
    log.info('[app] Esta PC se desenlazó de la principal')
    this.emit('state', this.state())
    this.emit('info', this.info())
    return { ok: true }
  }
}

function cleanName(name: string, fallback: string): string {
  const clean = String(name ?? '')
    .replace(/[\r\n\t]/g, ' ')
    .trim()
    .slice(0, 40)
  return clean || fallback
}

function describeLanError(message?: string): string {
  if (message?.includes('EADDRINUSE')) {
    return `El puerto ${LAN_PORT} ya lo está usando otro programa. Cierra el otro programa o avisa al encargado.`
  }
  return message ?? 'No se pudo abrir la conexión de red.'
}

function waitForState(
  emitter: AppController,
  done: (s: ConnectionState) => boolean,
  timeoutMs = 90_000
): Promise<void> {
  if (done(emitter.state())) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off('state', onState)
      reject(new Error('El sistema tardó demasiado en arrancar.'))
    }, timeoutMs)
    const onState = (s: ConnectionState): void => {
      if (!done(s)) return
      clearTimeout(timer)
      emitter.off('state', onState)
      resolve()
    }
    emitter.on('state', onState)
  })
}
