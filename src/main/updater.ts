import { app } from 'electron'
import { EventEmitter } from 'events'
import log from './logger'
import { describeUpdateError } from './update-errors'

/**
 * Actualizaciones automáticas desde GitHub Releases (fase D2, decisión del usuario):
 * - Revisa al abrir (después de un minuto) y cada 4 horas; baja la versión nueva sola.
 * - Avisa en la pantalla: "se instala al cerrar" + botón "Reiniciar y actualizar".
 * - NUNCA reinicia solo: a media atención en el mostrador sería un desastre.
 * - Se instala con elevate.exe (permiso de administrador) porque la instalación es para
 *   toda la PC. Eso lo decide el latest.yml de la versión NUEVA (isAdminRightsRequired,
 *   gracias a nsis.packElevateHelper). Hasta la 1.0.3 no venía: el instalador se abría
 *   sin permiso, Windows lo rechazaba y el programa ya se había cerrado: nunca instalaba.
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

type AutoUpdater = (typeof import('electron-updater'))['autoUpdater']

export class Updater extends EventEmitter {
  private state: UpdateState
  private updater: AutoUpdater | null = null
  private lastCheck: string | null = null
  private timers: NodeJS.Timeout[] = []
  /** Solo pruebas e2e sin empacar: finge que ya bajó esta versión */
  private readonly fakeVersion: string | null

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
    if (this.fakeVersion) this.state = { status: 'ready', version: this.fakeVersion }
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

  async start(): Promise<void> {
    if (this.state.status !== 'idle') return
    const { autoUpdater } = await import('electron-updater')
    this.updater = autoUpdater
    autoUpdater.logger = log
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.allowPrerelease = false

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
      const { message, detail } = describeUpdateError(err)
      log.warn(`[update] Error (${this.state.status}): ${err?.stack ?? err}`)
      if (this.state.status === 'installing') {
        // quitAndInstall no pudo correr el instalador: la app sigue abierta sin servidor
        this.setState({
          status: 'error',
          message: 'No se pudo instalar la versión nueva. Cierra el programa y ábrelo otra vez.',
          detail,
          lastCheck: this.lastCheck
        })
        this.hooks.onInstallFailed()
        return
      }
      // Si ya estaba lista, un error al volver a revisar no la quita
      if (this.state.status === 'ready') return
      this.setState({ status: 'error', message, detail, lastCheck: this.lastCheck })
    })

    this.timers.push(setTimeout(() => this.check(), FIRST_CHECK_MS))
    this.timers.push(setInterval(() => this.check(), CHECK_EVERY_MS))
  }

  /** Revisa ahora (botón "Buscar actualización" o "Actualizar esta PC"). */
  check(): UpdateState {
    const s = this.state.status
    if (
      !this.updater ||
      s === 'checking' ||
      s === 'downloading' ||
      s === 'ready' ||
      s === 'installing'
    )
      return this.state
    log.info(`[update] Buscando versión nueva (esta es la ${app.getVersion()})`)
    this.updater.checkForUpdates().catch((err) => {
      // Casi siempre llega también por el evento 'error'; si no, que no se quede en "Buscando…"
      if (this.state.status !== 'checking') return
      const { message, detail } = describeUpdateError(err)
      this.setState({ status: 'error', message, detail, lastCheck: this.lastCheck })
    })
    return this.state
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
    this.updater?.quitAndInstall(true, true)
    return { ok: true }
  }

  stop(): void {
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
  }
}
