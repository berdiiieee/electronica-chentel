import { app } from 'electron'
import { EventEmitter } from 'events'
import log from './logger'
import { describeUpdateError } from './update-errors'

/**
 * Actualizaciones automáticas desde GitHub Releases (fase D2, decisión del usuario):
 * - Revisa al abrir (después de un minuto) y cada 4 horas; baja la versión nueva sola.
 *   Si no pudo buscar (sin internet), lo intenta otra vez a los 10 minutos.
 * - Avisa en la pantalla: "se instala al cerrar" + botón "Reiniciar y actualizar".
 * - NUNCA reinicia solo: a media atención en el mostrador sería un desastre.
 * - Se instala con elevate.exe (permiso de administrador) porque la instalación es para
 *   toda la PC. Eso lo decide el latest.yml de la versión NUEVA (isAdminRightsRequired,
 *   gracias a nsis.packElevateHelper; viene desde la 1.0.4).
 * - Si algo falla (hasta cargar el actualizador) se dice en pantalla: de la 1.0.1 a la 1.0.4
 *   fallaba callado al abrir y nunca se buscó ninguna versión (ver `connect`).
 * - Antes de instalar se detiene el servidor en orden (WhatsApp y base); después
 *   corre el instalador (para toda la PC: Windows pide permiso de administrador).
 * Solo funciona en la app instalada en Windows; en desarrollo y en Mac queda apagado.
 */
export type UpdateState =
  | { status: 'off'; reason: string }
  | { status: 'idle'; lastCheck: string | null; upToDate: boolean }
  | { status: 'checking' }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'installing'; version: string }
  | { status: 'error'; message: string; detail?: string; lastCheck: string | null }

const FIRST_CHECK_MS = 60_000
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000
/** Si no se pudo buscar (la PC apenas prendía, se fue el internet), no esperar 4 horas */
const RETRY_MS = 10 * 60 * 1000

type AutoUpdater = (typeof import('electron-updater'))['autoUpdater']

export class Updater extends EventEmitter {
  private state: UpdateState
  private loading: Promise<AutoUpdater> | null = null
  private lastCheck: string | null = null
  private timers: NodeJS.Timeout[] = []
  private retry: NodeJS.Timeout | undefined
  /** Solo pruebas e2e sin empacar: finge que ya bajó esta versión */
  private readonly fakeVersion: string | null
  /** Solo pruebas e2e sin empacar: busca de verdad, pero en este servidor y no en GitHub */
  private readonly testFeed: string | null

  constructor(
    private readonly hooks: {
      /** Detener el servidor en orden antes de correr el instalador */
      beforeInstall: () => Promise<void>
      /** El instalador no arrancó: volver a levantar el servidor para seguir trabajando */
      onInstallFailed: () => void
    }
  ) {
    super()
    const e2e = process.env.CHENTEL_E2E === '1' && !app.isPackaged
    this.fakeVersion = e2e ? (process.env.CHENTEL_E2E_FAKE_UPDATE ?? null) : null
    this.testFeed = e2e ? (process.env.CHENTEL_E2E_UPDATE_FEED ?? null) : null
    if (this.fakeVersion) this.state = { status: 'ready', version: this.fakeVersion }
    else if (this.testFeed) this.state = { status: 'idle', lastCheck: null, upToDate: false }
    else if (!app.isPackaged)
      this.state = { status: 'off', reason: 'En desarrollo no se buscan versiones nuevas.' }
    else if (process.platform !== 'win32')
      this.state = { status: 'off', reason: 'Las actualizaciones automáticas son para Windows.' }
    else this.state = { status: 'idle', lastCheck: null, upToDate: false }
  }

  getState(): UpdateState {
    return this.state
  }

  private setState(state: UpdateState): void {
    this.state = state
    this.emit('state', state)
  }

  private fail(err: unknown): void {
    const { message, detail } = describeUpdateError(err)
    // Solo lo que falló al buscar: una bajada que falla no se repite cada rato (son 100 MB)
    if (this.state.status === 'checking') {
      clearTimeout(this.retry)
      this.retry = setTimeout(() => this.check(), RETRY_MS)
    }
    this.setState({ status: 'error', message, detail, lastCheck: this.lastCheck })
  }

  async start(): Promise<void> {
    if (this.state.status !== 'idle') return
    await this.load().catch((err) => {
      log.error(`[update] No se pudo cargar el actualizador: ${err?.stack ?? err}`)
      this.fail(err)
    })
    this.timers.push(setTimeout(() => this.check(), FIRST_CHECK_MS))
    this.timers.push(setInterval(() => this.check(), CHECK_EVERY_MS))
  }

  /** Carga electron-updater una sola vez; si falla, la siguiente revisión lo intenta otra vez */
  private load(): Promise<AutoUpdater> {
    this.loading ??= this.connect().catch((err) => {
      this.loading = null
      throw err
    })
    return this.loading
  }

  private async connect(): Promise<AutoUpdater> {
    // Ojo: electron-updater es CommonJS y publica `autoUpdater` con un getter, así que import()
    // NO lo da por nombre, solo dentro de `default`. Hasta la 1.0.4 se pedía por nombre: llegaba
    // vacío, esto tronaba al abrir sin que nadie lo viera y la app instalada nunca buscó
    // versiones, ni sola ni con el botón. Lo cuida scripts/e2e/flujos/d-buscar-version.mjs.
    const { autoUpdater } = (await import('electron-updater')).default
    autoUpdater.logger = log
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.allowPrerelease = false
    if (this.testFeed) {
      autoUpdater.forceDevUpdateConfig = true
      autoUpdater.setFeedURL({ provider: 'generic', url: this.testFeed })
    }

    autoUpdater.on('checking-for-update', () => this.setState({ status: 'checking' }))
    autoUpdater.on('update-not-available', () => {
      this.lastCheck = new Date().toISOString()
      this.setState({ status: 'idle', lastCheck: this.lastCheck, upToDate: true })
    })
    autoUpdater.on('update-available', (info) => {
      log.info(`[update] Hay una versión nueva: ${info.version}; se está bajando`)
      this.setState({ status: 'downloading', version: info.version, percent: 0 })
    })
    autoUpdater.on('download-progress', (p) => {
      if (this.state.status === 'downloading')
        this.setState({ ...this.state, percent: Math.round(p.percent) })
    })
    autoUpdater.on('update-downloaded', (info) => {
      log.info(`[update] Versión ${info.version} lista; se instala al cerrar o con el botón`)
      this.lastCheck = new Date().toISOString()
      this.setState({ status: 'ready', version: info.version })
    })
    autoUpdater.on('error', (err) => {
      log.warn(`[update] Error (${this.state.status}): ${err?.stack ?? err}`)
      if (this.state.status === 'installing') {
        // quitAndInstall no pudo correr el instalador: la app sigue abierta sin servidor
        this.setState({
          status: 'error',
          message: 'No se pudo instalar la versión nueva. Cierra el programa y ábrelo otra vez.',
          detail: describeUpdateError(err).detail,
          lastCheck: this.lastCheck
        })
        this.hooks.onInstallFailed()
        return
      }
      // Si ya estaba lista, un error al volver a revisar no la quita
      if (this.state.status === 'ready') return
      this.fail(err)
    })
    return autoUpdater
  }

  /** Revisa ahora (botón "Buscar versión nueva" o "Actualizar esta PC"). */
  check(): UpdateState {
    // Apagado, buscando, bajando, lista o instalando: no hay nada nuevo que hacer
    if (this.state.status !== 'idle' && this.state.status !== 'error') return this.state
    log.info(`[update] Buscando versión nueva (esta es la ${app.getVersion()})`)
    this.setState({ status: 'checking' })
    void this.search()
    return this.state
  }

  private async search(): Promise<void> {
    try {
      const updater = await this.load()
      const result = await updater.checkForUpdates()
      if (!result) throw new Error('electron-updater no quiso buscar')
      await result.downloadPromise
    } catch (err) {
      // Casi siempre ya llegó por el evento 'error'; si no, que no se quede en "Buscando…"
      if (this.state.status === 'checking') {
        log.warn(`[update] No se pudo buscar: ${err instanceof Error ? err.stack : err}`)
        this.fail(err)
      }
    }
  }

  /** "Reiniciar y actualizar": detiene el servidor en orden y corre el instalador. */
  async install(): Promise<{ ok: boolean; error?: string }> {
    if (this.state.status !== 'ready')
      return { ok: false, error: 'Todavía no hay una versión lista.' }
    const version = this.state.version
    this.setState({ status: 'installing', version })
    if (this.fakeVersion) {
      log.info(`[update] (prueba) se instalaría la versión ${version}`)
      return { ok: true }
    }
    log.info(`[update] Instalando la versión ${version} (Windows pide permiso de administrador)`)
    try {
      await this.hooks.beforeInstall()
    } catch (err) {
      log.warn(
        `[update] El servidor no cerró en orden: ${err instanceof Error ? err.message : err}`
      )
    }
    // Silencioso y vuelve a abrir el programa al terminar (Windows pide permiso de administrador)
    const updater = await this.load()
    updater.quitAndInstall(true, true)
    return { ok: true }
  }

  stop(): void {
    for (const t of this.timers) clearTimeout(t)
    clearTimeout(this.retry)
    this.timers = []
  }
}
