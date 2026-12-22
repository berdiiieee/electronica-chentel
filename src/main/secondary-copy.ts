import fs from 'fs'
import path from 'path'
import type { RemotePrincipalTarget } from './targets/remote'
import log from './logger'

/**
 * PC secundaria: una vez al día baja el respaldo más nuevo de la principal (ya
 * cifrado) a su propia carpeta. Así, si se pierde la PC principal, queda otra copia.
 */
const EVERY_MS = 20 * 60 * 60_000
const CHECK_MS = 60 * 60_000
const KEEP = 7

export class SecondaryCopier {
  private timer: NodeJS.Timeout | null = null
  private busy = false

  constructor(
    private target: RemotePrincipalTarget,
    private folder: string,
    private getLast: () => { lastAt: string; file: string } | undefined,
    private setLast: (last: { lastAt: string; file: string }) => void
  ) {}

  start(): void {
    const tick = (): void => void this.maybeCopy()
    this.target.on('state', (s: { status: string }) => s.status === 'ready' && tick())
    this.timer = setInterval(tick, CHECK_MS)
    if (this.target.getState().status === 'ready') tick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  /** Devuelve el error para mostrarlo (o null si salió bien o no tocaba). */
  async maybeCopy(force = false): Promise<string | null> {
    const last = this.getLast()
    if (this.busy) return force ? 'Ya se está copiando. Espera unos segundos.' : null
    if (this.target.getState().status !== 'ready')
      return force ? 'No hay conexión con la PC principal.' : null
    if (!force && last && Date.now() - new Date(last.lastAt).getTime() < EVERY_MS) return null
    this.busy = true
    try {
      fs.mkdirSync(this.folder, { recursive: true })
      const result = await this.target.download('/backup/latest', this.folder, (name) =>
        fs.existsSync(path.join(this.folder, name))
      )
      if (!result) return 'La PC principal todavía no tiene respaldos.'
      this.setLast({ lastAt: new Date().toISOString(), file: result.name })
      if (result.downloaded) {
        log.info(`[copia] Respaldo de la principal guardado: ${result.name}`)
        await this.target.request({
          method: 'POST',
          path: '/backup/remote-copy',
          body: JSON.stringify({ file: result.name, sizeBytes: result.size })
        })
        this.prune()
      }
      return null
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      log.warn('[copia] No se pudo bajar el respaldo:', message)
      return `No se pudo copiar el respaldo: ${message}`
    } finally {
      this.busy = false
    }
  }

  private prune(): void {
    const files = fs
      .readdirSync(this.folder)
      .filter((f) => /^chentel-.*\.chbk$/.test(f))
      .sort()
      .reverse()
    for (const f of files.slice(KEEP)) fs.rmSync(path.join(this.folder, f), { force: true })
  }
}
