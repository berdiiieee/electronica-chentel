import os from 'os'
import fs from 'fs'
import { app } from 'electron'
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
import { SecondaryCopier } from './secondary-copy'
import {
  inspectBackup,
  swapDatabase,
  unlockBackup,
  type BackupInfo,
  type PendingRestore
} from './restore'
import log from './logger'
import {
  DEFAULT_LABEL_PRINT_MODE,
  isLabelPrintMode,
  normalizeLabelSettings,
  type LabelSettings,
  type LabelPrintMode
} from './label-print'
import path from 'path'

export const LAN_PORT = Number(process.env.CHENTEL_LAN_PORT) || 47800

export interface AppInfo {
  mode: 'principal' | 'secundaria' | null
  deviceName: string | null
  principal: { name: string; host: string } | null
  /** Solo principal: si la red está abierta, o por qué no */
  lan: { ready: boolean; port: number; error?: string } | null
  /** Solo principal: sus direcciones en la red del local (para escribirlas a mano) */
  addresses: string[]
  /** Principal: carpeta de respaldos por defecto. Secundaria: carpeta de su copia diaria */
  backupDir: string
  /** Solo secundaria: última copia del respaldo de la principal */
  secondaryCopy: { lastAt: string; file: string } | null
}

/**
 * Versión del programa. Solo en las pruebas e2e se puede fingir otra
 * (CHENTEL_E2E_FAKE_VERSION) para probar la pantalla "versiones distintas".
 */
function appVersion(): string {
  const fake = process.env.CHENTEL_E2E === '1' && !app.isPackaged
  return (fake && process.env.CHENTEL_E2E_FAKE_VERSION) || app.getVersion()
}

/** Nombre de la última migración que trae este programa (identifica el esquema de la base). */
function lastMigration(dir: string): string {
  try {
    return (
      fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .pop() ?? 'desconocido'
    )
  } catch {
    return 'desconocido'
  }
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
  private copier: SecondaryCopier | null = null
  private pendingRestore: PendingRestore | null = null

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
      addresses: this.config.mode === 'principal' ? localAddresses() : [],
      backupDir: this.paths.backupDir,
      secondaryCopy: this.config.secondaryCopy ?? null
    }
  }

  labelPrinter(): string | null {
    return this.config.labelPrinter ?? null
  }

  labelPrintMode(): LabelPrintMode {
    const mode = this.config.labelPrintMode
    return isLabelPrintMode(mode) ? mode : DEFAULT_LABEL_PRINT_MODE
  }

  setLabelPrintMode(mode: LabelPrintMode): void {
    this.config = { ...this.config, labelPrintMode: mode }
    writeConfig(this.paths.configPath, this.config)
  }

  /** Diseño, tamaño de letra y márgenes de la etiqueta en esta PC */
  labelSettings(): LabelSettings {
    return normalizeLabelSettings({
      design: this.config.labelDesign,
      scale: this.config.labelScale,
      margins: this.config.labelMargins
    })
  }

  setLabelSettings(value: unknown): LabelSettings {
    const next = normalizeLabelSettings(value)
    this.config = {
      ...this.config,
      labelDesign: next.design,
      labelScale: next.scale,
      labelMargins: next.margins
    }
    writeConfig(this.paths.configPath, this.config)
    return next
  }

  setLabelPrinter(name: string | null): void {
    this.config = { ...this.config, labelPrinter: name }
    writeConfig(this.paths.configPath, this.config)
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
    this.copier?.stop()
    await this.target?.stop()
  }

  isRunning(): boolean {
    return this.target !== null
  }

  /** Antes de instalar una versión nueva: detiene todo en orden (WhatsApp, base, copia diaria). */
  async stopForUpdate(): Promise<void> {
    await this.stop()
    this.target = null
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
      CHENTEL_BACKUP_DEFAULT_DIR: this.paths.backupDir,
      CHENTEL_APP_VERSION: appVersion(),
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
    server.on('server-message', (msg: { type: string; key?: string }) => {
      if (msg.type === 'backup-key-new' && msg.key) {
        try {
          writeSecret(this.paths.dataDir, 'backupKey', msg.key)
          log.info('[respaldo] Llave de respaldos guardada en esta PC')
        } catch (err) {
          log.error('[respaldo] No se pudo guardar la llave de respaldos:', err)
        }
      }
    })
    this.attach(
      new LocalServerTarget(server, (s) => {
        this.sendBackupKey(s)
        void this.openLan(s)
      })
    )
  }

  /** Cada vez que el servidor arranca se le pasa la llave de respaldos (si ya hay). */
  private sendBackupKey(server: ServerManager): void {
    try {
      const key = readSecret(this.paths.dataDir, 'backupKey')
      if (key) server.postMessage({ type: 'backup-key', key })
    } catch (err) {
      log.error('[respaldo] No se pudo leer la llave de respaldos:', err)
    }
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
    const local = { version: appVersion(), schema: lastMigration(this.paths.migrationsDir) }
    const remote = new RemotePrincipalTarget(link, token, local, (host, port) => {
      if (!this.config.principal) return
      this.config.principal = { ...this.config.principal, host, port }
      writeConfig(this.paths.configPath, this.config)
      this.emit('info', this.info())
    })
    this.attach(remote)
    this.copier = new SecondaryCopier(
      remote,
      this.paths.backupDir,
      () => this.config.secondaryCopy,
      (last) => {
        this.config.secondaryCopy = last
        writeConfig(this.paths.configPath, this.config)
        this.emit('info', this.info())
      }
    )
    this.copier.start()
  }

  /** Secundaria: bajar ya la copia del respaldo de la principal. */
  async copyBackupNow(): Promise<{ ok: boolean; error?: string }> {
    if (!this.copier) return { ok: false, error: 'Esta PC no es la secundaria.' }
    const error = await this.copier.maybeCopy(true)
    return error ? { ok: false, error } : { ok: true }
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
    this.copier?.stop()
    this.copier = null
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

  /* ----------------------------- restaurar ----------------------------- */

  inspectBackup(file: string): BackupInfo {
    return inspectBackup(file)
  }

  /** Abre el respaldo con la contraseña o el código y lo revisa (aún no cambia nada). */
  async unlockBackup(
    file: string,
    secret: string
  ): Promise<PendingRestore['summary'] & { info: BackupInfo }> {
    if (this.config.mode === 'secundaria')
      throw new Error('Los respaldos se restauran en la PC principal.')
    this.pendingRestore = await unlockBackup(
      file,
      secret,
      path.join(this.paths.dataDir, 'tmp'),
      this.paths.migrationsDir
    )
    return { ...this.pendingRestore.summary, info: this.pendingRestore.info }
  }

  /**
   * Reemplaza la base con el respaldo ya abierto. En una PC principal que ya
   * trabaja pide el PIN (lo revisa el servidor). En una PC nueva (asistente) la
   * deja como principal con el nombre dado.
   */
  async applyRestore(deviceName?: string): Promise<RestoreResult> {
    const pending = this.pendingRestore
    if (!pending)
      return { ok: false, error: 'Primero abre el respaldo con la contraseña o el código.' }
    if (this.config.mode === 'secundaria')
      return { ok: false, error: 'Los respaldos se restauran en la PC principal.' }

    if (this.config.mode === 'principal') {
      const check = await this.request({ method: 'POST', path: '/admin/check' })
      if (!check.ok) {
        const data = check.data as { error?: string; code?: string } | null
        return {
          ok: false,
          error: data?.error ?? 'Se necesita el PIN del encargado.',
          code: data?.code
        }
      }
      log.info(`[restaurar] Deteniendo el sistema para restaurar ${pending.info.name}`)
      await this.target?.stop()
      this.target = null
    } else {
      this.config = { mode: 'principal', deviceName: cleanName(deviceName ?? '', 'Taller') }
    }

    let savedCopy: string | null
    try {
      savedCopy = swapDatabase(pending, this.paths.dbPath, this.paths.dataDir)
      writeSecret(this.paths.dataDir, 'backupKey', pending.dek.toString('base64'))
    } catch (err) {
      log.error('[restaurar] Falló:', err)
      if (this.config.mode === 'principal' && !this.target) this.startPrincipal()
      return { ok: false, error: err instanceof Error ? err.message : 'No se pudo restaurar.' }
    }
    writeConfig(this.paths.configPath, this.config)
    this.pendingRestore = null
    log.info(
      `[restaurar] Base reemplazada con ${pending.info.name}${savedCopy ? `; la anterior quedó en ${savedCopy}` : ''}`
    )
    this.startPrincipal()
    void waitForState(this, (s) => s.status === 'ready').then(() =>
      this.request({
        method: 'POST',
        path: '/backup/restored',
        body: JSON.stringify({ file: pending.info.name, createdAt: pending.info.createdAt })
      })
    )
    return { ok: true, savedCopy }
  }
}

export type RestoreResult =
  | { ok: true; savedCopy: string | null }
  | { ok: false; error: string; code?: string }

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
