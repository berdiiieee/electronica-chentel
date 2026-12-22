import fs from 'fs'
import path from 'path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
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

  /* ----------------------------- respaldos ----------------------------- */

  ipcMain.handle('chentel:choose-folder', async (e, defaultPath?: string) => {
    const fake = e2eDialogAnswer('FOLDER')
    if (fake) return fake
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts: Electron.OpenDialogOptions = {
      title: 'Carpeta de respaldos',
      defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined,
      properties: ['openDirectory', 'createDirectory']
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })

  ipcMain.handle('chentel:open-folder', async (_e, folder: string) => {
    if (typeof folder !== 'string' || !path.isAbsolute(folder) || !fs.existsSync(folder))
      return false
    if (!fs.statSync(folder).isDirectory()) return false
    return (await shell.openPath(folder)) === ''
  })

  const inspect = (
    file: string
  ):
    | { ok: true; info: ReturnType<AppController['inspectBackup']> }
    | { ok: false; error: string } => {
    try {
      return { ok: true, info: controller.inspectBackup(file) }
    } catch (err) {
      return { ok: false, error: errorMessage(err, 'No se pudo leer el respaldo.') }
    }
  }

  /** Elegir un archivo .chbk con el diálogo del sistema. */
  ipcMain.handle('chentel:backup-pick-file', async (e, defaultPath?: string) => {
    const fake = e2eDialogAnswer('FILE')
    if (fake) return inspect(fake)
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts: Electron.OpenDialogOptions = {
      title: 'Elegir el respaldo',
      defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined,
      filters: [{ name: 'Respaldo de Electrónica Chentel', extensions: ['chbk'] }],
      properties: ['openFile']
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    return inspect(r.filePaths[0])
  })

  /** Un respaldo de la carpeta de la principal (por nombre, nunca una ruta cualquiera). */
  ipcMain.handle('chentel:backup-inspect', (_e, folder: string, name: string) => {
    if (
      typeof folder !== 'string' ||
      !path.isAbsolute(folder) ||
      !/^chentel-[\w-]+\.chbk$/.test(String(name))
    ) {
      return { ok: false, error: 'Respaldo inválido' }
    }
    return inspect(path.join(folder, name))
  })

  ipcMain.handle('chentel:backup-unlock', async (_e, file: string, secret: string) => {
    try {
      const summary = await controller.unlockBackup(String(file ?? ''), String(secret ?? ''))
      return { ok: true, summary }
    } catch (err) {
      return { ok: false, error: errorMessage(err, 'No se pudo abrir el respaldo.') }
    }
  })

  ipcMain.handle('chentel:backup-restore', (_e, deviceName?: string) =>
    controller.applyRestore(typeof deviceName === 'string' ? deviceName : undefined)
  )

  ipcMain.handle('chentel:copy-backup-now', () => controller.copyBackupNow())

  controller.on('state', (state) => broadcast('chentel:connection', state))
  controller.on('event', (event) => broadcast('chentel:event', event))
  controller.on('info', (info) => broadcast('chentel:app-info', info))
}

/**
 * Solo en las pruebas automáticas (nunca en la app instalada): la ventana de
 * "Elegir archivo/carpeta" del sistema no se puede manejar desde la prueba.
 */
function e2eDialogAnswer(kind: 'FILE' | 'FOLDER'): string | null {
  if (process.env.CHENTEL_E2E !== '1' || app.isPackaged) return null
  return process.env[`CHENTEL_E2E_PICK_${kind}`] || null
}
