import crypto from 'crypto'
import os from 'os'
import { EventEmitter } from 'events'
import { utilityProcess, type UtilityProcess } from 'electron'
import log from './logger'

export type ServerStatus = 'starting' | 'ready' | 'failed' | 'stopped'
export interface ServerState {
  status: ServerStatus
  port?: number
  error?: string
}

const MAX_RESTARTS = 3
const RESTART_WINDOW_MS = 5 * 60_000
const START_TIMEOUT_MS = 60_000

/**
 * Arranca y vigila el servidor interno (Express + SQLite + WhatsApp) en un
 * proceso aparte. Si se cae lo reinicia (máximo 3 veces en 5 minutos); si no se
 * recupera, avisa a la pantalla para mostrar un error claro.
 */
export class ServerManager extends EventEmitter {
  /** Llave aleatoria por sesión: el servidor rechaza cualquier petición sin ella */
  readonly token = crypto.randomBytes(32).toString('hex')
  private child: UtilityProcess | null = null
  private state: ServerState = { status: 'stopped' }
  private restarts: number[] = []
  private stopping = false
  private lastError: string | undefined
  private startTimer: NodeJS.Timeout | null = null

  constructor(
    private entry: string,
    private env: Record<string, string>
  ) {
    super()
  }

  getState(): ServerState {
    return this.state
  }

  private setState(state: ServerState): void {
    this.state = state
    this.emit('state', state)
  }

  start(): void {
    if (this.child) return
    this.stopping = false
    this.lastError = undefined
    this.setState({ status: 'starting' })
    log.info('[server] Iniciando servidor interno')

    const child = utilityProcess.fork(this.entry, [], {
      env: {
        ...process.env,
        CHENTEL_DEVICE_NAME: os.hostname(),
        ...this.env,
        CHENTEL_API_TOKEN: this.token
      },
      stdio: 'pipe',
      serviceName: 'Chentel servidor'
    })
    this.child = child

    child.stdout?.on('data', (d: Buffer) => log.info(d.toString().trimEnd()))
    child.stderr?.on('data', (d: Buffer) => log.warn(d.toString().trimEnd()))

    child.on('message', (msg: { type?: string; port?: number; message?: string }) => {
      if (msg?.type === 'lan-ready' || msg?.type === 'lan-error') {
        this.emit('lan', msg)
        return
      }
      if (msg?.type && msg.type !== 'ready' && msg.type !== 'fatal') {
        this.emit('server-message', msg)
        return
      }
      if (msg?.type === 'ready' && msg.port) {
        if (this.startTimer) clearTimeout(this.startTimer)
        log.info(`[server] Listo en el puerto ${msg.port}`)
        this.setState({ status: 'ready', port: msg.port })
      } else if (msg?.type === 'fatal') {
        this.lastError = msg.message
      }
    })

    child.on('exit', (code) => {
      if (this.startTimer) clearTimeout(this.startTimer)
      this.child = null
      if (this.stopping) {
        this.setState({ status: 'stopped' })
        return
      }
      log.error(`[server] Se detuvo inesperadamente (código ${code})`)
      const now = Date.now()
      this.restarts = this.restarts.filter((t) => now - t < RESTART_WINDOW_MS)
      if (this.restarts.length < MAX_RESTARTS) {
        this.restarts.push(now)
        setTimeout(() => {
          if (!this.stopping) this.start()
        }, 1000)
      } else {
        this.setState({
          status: 'failed',
          error: this.lastError ?? 'El sistema se detuvo varias veces seguidas.'
        })
      }
    })

    this.startTimer = setTimeout(() => {
      if (this.state.status === 'starting') {
        this.lastError = 'El sistema tardó demasiado en arrancar.'
        log.error('[server] No respondió a tiempo; se reinicia')
        this.child?.kill()
      }
    }, START_TIMEOUT_MS)
  }

  /** Espera a que el servidor esté listo y devuelve su puerto. */
  waitReady(timeoutMs = START_TIMEOUT_MS): Promise<number> {
    if (this.state.status === 'ready' && this.state.port) return Promise.resolve(this.state.port)
    if (this.state.status === 'failed') return Promise.reject(new Error(this.state.error))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off('state', onState)
        reject(new Error('El sistema no respondió a tiempo.'))
      }, timeoutMs)
      const onState = (s: ServerState): void => {
        if (s.status === 'ready' && s.port) {
          clearTimeout(timer)
          this.off('state', onState)
          resolve(s.port)
        } else if (s.status === 'failed') {
          clearTimeout(timer)
          this.off('state', onState)
          reject(new Error(s.error))
        }
      }
      this.on('state', onState)
    })
  }

  /** Mensaje al servidor (por ejemplo, el certificado para abrir el canal de red). */
  postMessage(message: unknown): void {
    this.child?.postMessage(message)
  }

  /** Volver a intentar después de un fallo (botón "Reintentar"). */
  retry(): void {
    this.restarts = []
    if (!this.child) this.start()
  }

  /** Cierre ordenado: WhatsApp, conexiones y base de datos. */
  isRunning(): boolean {
    return this.child !== null
  }

  async stop(): Promise<void> {
    // Antes de revisar el proceso: así un reinicio pendiente ya no arranca
    this.stopping = true
    const child = this.child
    if (!child) return
    await new Promise<void>((resolve) => {
      // Hasta 20 s para el respaldo de cierre, más el cierre de la base
      const timer = setTimeout(() => {
        log.warn('[server] No cerró a tiempo; se fuerza')
        child.kill()
        resolve()
      }, 30_000)
      child.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
      child.postMessage({ type: 'shutdown' })
    })
  }
}
