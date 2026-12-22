import { BrowserWindow, ipcMain } from 'electron'
import type { AppController } from './app-controller'
import type { BridgeRequest } from './targets/types'
import { PairError } from './pairing'
import { printRecoveryLabel, saveRecoveryPdf } from './recovery-label'
import {
  generateRecoveryCode,
  normalizeRecoveryCode,
  formatRecoveryCode
} from '../../server/src/lib/secret-hash'
import log from './logger'

const METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(channel, payload)
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof PairError) return err.message
  if (err instanceof Error && err.message) return err.message
  return fallback
}

/**
 * La pantalla nunca habla con la red: pide los datos por IPC y aquí se hace la
 * petición con la llave (local o de dispositivo). La llave nunca llega a la interfaz.
 */
export function registerApiBridge(controller: AppController): void {
  ipcMain.handle('chentel:request', async (_event, req: BridgeRequest) => {
    const method = String(req?.method ?? 'GET').toUpperCase()
    const path = String(req?.path ?? '')
    if (!METHODS.has(method) || !path.startsWith('/') || path.includes('..')) {
      return { ok: false, status: 400, data: { error: 'Petición inválida' } }
    }
    const body = typeof req.body === 'string' ? req.body : undefined
    return controller.request({ method, path, body })
  })

  ipcMain.handle('chentel:connection', () => controller.state())
  ipcMain.handle('chentel:retry', () => controller.retry())
  ipcMain.handle('chentel:app-info', () => controller.info())

  ipcMain.handle('chentel:setup-principal', async (_e, deviceName: string) => {
    try {
      await controller.setupPrincipal(String(deviceName ?? ''))
      return { ok: true }
    } catch (err) {
      log.error('[setup] principal:', err)
      return { ok: false, error: errorMessage(err, 'No se pudo configurar esta PC.') }
    }
  })

  ipcMain.handle('chentel:discover', () => controller.discover())

  ipcMain.handle(
    'chentel:pair',
    async (
      _e,
      opts: { host: string; port?: number; code: string; deviceName: string; fingerprint?: string }
    ) => {
      try {
        await controller.pair({
          host: String(opts?.host ?? ''),
          port: opts?.port ? Number(opts.port) : undefined,
          code: String(opts?.code ?? ''),
          deviceName: String(opts?.deviceName ?? ''),
          fingerprint: opts?.fingerprint ? String(opts.fingerprint) : undefined
        })
        return { ok: true }
      } catch (err) {
        log.warn('[setup] enlace:', err instanceof Error ? err.message : err)
        return { ok: false, error: errorMessage(err, 'No se pudo enlazar con la PC principal.') }
      }
    }
  )

  ipcMain.handle('chentel:unlink-self', () => controller.unlinkSelf())

  ipcMain.handle('chentel:new-recovery-code', () => generateRecoveryCode())

  ipcMain.handle('chentel:print-recovery', async (_e, code: string, businessName: string) => {
    const normalized = normalizeRecoveryCode(String(code ?? ''))
    if (!normalized) return { ok: false, error: 'Código inválido' }
    return printRecoveryLabel(
      formatRecoveryCode(normalized),
      String(businessName ?? '').slice(0, 80)
    )
  })

  ipcMain.handle('chentel:save-recovery-pdf', async (_e, code: string, businessName: string) => {
    const normalized = normalizeRecoveryCode(String(code ?? ''))
    if (!normalized) return { ok: false }
    try {
      return await saveRecoveryPdf(
        formatRecoveryCode(normalized),
        String(businessName ?? '').slice(0, 80)
      )
    } catch (err) {
      log.error('[etiqueta] PDF:', err)
      return { ok: false }
    }
  })

  controller.on('state', (state) => broadcast('chentel:connection', state))
  controller.on('event', (event) => broadcast('chentel:event', event))
  controller.on('info', (info) => broadcast('chentel:app-info', info))
}
