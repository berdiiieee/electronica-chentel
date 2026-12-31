import fs from 'fs'
import path from 'path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { AppController } from './app-controller'
import type { Updater, UpdateState } from './updater'
import { getNetworkProfiles } from './network-profile'
import { isLabelPrintMode, maxLabelScale } from './label-print'
import type { BridgeRequest } from './targets/types'
import { PairError } from './pairing'
import { printRecoveryLabel, saveRecoveryPdf } from './recovery-label'
import {
  labelsForNote,
  printLabels,
  saveLabelsPdf,
  labelPreviewPngs,
  sampleLabel,
  type DeviceLabel
} from './device-label'
import { customLabelsHtml } from './custom-label'
import { labelTitle } from './label-text'
import { labelHtmlPngs, printLabelHtml, saveLabelHtmlPdf } from './label-output'
import { labelSchema, type LabelData } from '../../server/src/lib/label-data'
import {
  generateRecoveryCode,
  normalizeRecoveryCode,
  formatRecoveryCode
} from '../../server/src/lib/secret-hash'
import { openWhatsAppWeb } from './whatsapp-web'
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
export function registerApiBridge(controller: AppController, updater: Updater): void {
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

  ipcMain.handle('chentel:open-whatsapp', (_e, phone: unknown, country: unknown, text: unknown) =>
    openWhatsAppWeb(phone, country, text)
  )

  ipcMain.handle('chentel:new-recovery-code', () => generateRecoveryCode())

  ipcMain.handle('chentel:print-recovery', async (_e, code: string, businessName: string) => {
    const normalized = normalizeRecoveryCode(String(code ?? ''))
    if (!normalized) return { ok: false, error: 'Código inválido' }
    return printRecoveryLabel(
      formatRecoveryCode(normalized),
      String(businessName ?? '').slice(0, 80),
      controller.labelPrintMode(),
      controller.labelSettings().margins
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
      return { ok: false, error: errorMessage(err, 'No se pudo guardar el PDF.') }
    }
  })

  /* ------------------------ etiquetas de aparatos ------------------------ */

  /** Datos para las etiquetas: se piden al servidor por el mismo camino que la pantalla. */
  async function noteLabels(
    noteId: string,
    itemIds: unknown,
    copies: unknown
  ): Promise<{ labels: DeviceLabel[]; businessName: string; ticket: string }> {
    const id = String(noteId ?? '')
    if (!/^[\w-]+$/.test(id)) throw new Error('Nota inválida')
    const [note, settings] = await Promise.all([
      controller.request({ method: 'GET', path: `/service-notes/${id}` }),
      controller.request({ method: 'GET', path: '/settings' })
    ])
    if (!note.ok) {
      const err = (note.data as { error?: string } | null)?.error
      throw new Error(err ?? 'No se pudo leer la nota')
    }
    const ids = Array.isArray(itemIds) ? itemIds.map(String) : null
    const data = note.data as Parameters<typeof labelsForNote>[0]
    const businessName =
      (settings.ok && (settings.data as { businessName?: string })?.businessName) ||
      'Electrónica Chentel'
    return {
      labels: labelsForNote(data, ids, Number(copies) || 1),
      businessName,
      ticket: data.ticketNumber
    }
  }

  ipcMain.handle(
    'chentel:print-device-labels',
    async (_e, noteId: string, itemIds?: string[] | null, copies?: number) => {
      try {
        const { labels, businessName } = await noteLabels(noteId, itemIds, copies)
        // En las pruebas e2e no hay impresora: lo que se imprimiría se guarda en un PDF
        const fake = e2eDialogAnswer('PRINT')
        if (fake) {
          const pdf = await saveLabelsPdf(
            labels,
            businessName,
            '',
            fake,
            controller.labelSettings()
          )
          return { ok: pdf.ok }
        }
        return await printLabels(
          labels,
          businessName,
          controller.labelPrinter(),
          controller.labelPrintMode(),
          controller.labelSettings()
        )
      } catch (err) {
        log.error('[etiqueta] aparato:', err)
        return { ok: false, error: errorMessage(err, 'No se pudo imprimir la etiqueta.') }
      }
    }
  )

  ipcMain.handle(
    'chentel:save-device-labels-pdf',
    async (_e, noteId: string, itemIds?: string[] | null, copies?: number) => {
      try {
        const { labels, businessName, ticket } = await noteLabels(noteId, itemIds, copies)
        return await saveLabelsPdf(
          labels,
          businessName,
          `Etiquetas ${ticket}`,
          e2eDialogAnswer('SAVE'),
          controller.labelSettings()
        )
      } catch (err) {
        log.error('[etiqueta] PDF:', err)
        return { ok: false, error: errorMessage(err, 'No se pudo guardar el PDF.') }
      }
    }
  )

  ipcMain.handle('chentel:list-printers', async (e) => {
    try {
      const list = await e.sender.getPrintersAsync()
      return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name }))
    } catch (err) {
      log.warn('[etiqueta] No se pudo leer la lista de impresoras:', err)
      return []
    }
  })
  ipcMain.handle('chentel:get-label-printer', () => controller.labelPrinter())
  ipcMain.handle('chentel:set-label-printer', (_e, name: string | null) => {
    controller.setLabelPrinter(name ? String(name).slice(0, 200) : null)
    return { ok: true }
  })
  async function businessName(): Promise<string> {
    const res = await controller.request({ method: 'GET', path: '/settings' })
    return (
      (res.ok && (res.data as { businessName?: string })?.businessName) || 'Electrónica Chentel'
    )
  }
  /** Ajustes de la etiqueta + el % más grande que cabe con esos márgenes */
  function labelSettingsView(): ReturnType<typeof controller.labelSettings> & { maxScale: number } {
    const settings = controller.labelSettings()
    return { ...settings, maxScale: maxLabelScale(settings.design, settings.margins) }
  }
  ipcMain.handle('chentel:print-test-label', async () =>
    printLabels(
      [sampleLabel()],
      await businessName(),
      controller.labelPrinter(),
      controller.labelPrintMode(),
      controller.labelSettings()
    )
  )
  ipcMain.handle('chentel:get-label-settings', () => labelSettingsView())
  ipcMain.handle('chentel:set-label-settings', (_e, settings: unknown) => {
    controller.setLabelSettings(settings)
    return labelSettingsView()
  })
  /**
   * Imagen de una etiqueta con los ajustes guardados: la de prueba, o la de la
   * última nota (para ver cómo sale una de verdad).
   */
  ipcMain.handle('chentel:label-preview', async (_e, sample?: unknown) => {
    try {
      let label = sampleLabel()
      if (sample === 'last-note') {
        const list = await controller.request({ method: 'GET', path: '/service-notes?limit=1' })
        const id = (list.data as { notes?: Array<{ id: string }> } | null)?.notes?.[0]?.id
        if (id) label = (await noteLabels(id, null, 1)).labels[0] ?? label
      }
      const [img] = await labelPreviewPngs(
        [label],
        await businessName(),
        controller.labelSettings()
      )
      return img ?? null
    } catch (err) {
      log.warn('[etiqueta] vista previa:', err)
      return null
    }
  })
  /** Imágenes de las etiquetas de una nota (una por aparato, sin copias), como van a salir */
  ipcMain.handle(
    'chentel:device-labels-preview',
    async (_e, noteId: string, itemIds?: string[] | null) => {
      try {
        const { labels, businessName: name } = await noteLabels(noteId, itemIds, 1)
        return await labelPreviewPngs(labels.slice(0, 4), name, controller.labelSettings())
      } catch (err) {
        log.warn('[etiqueta] vista previa de la nota:', err)
        return []
      }
    }
  )
  /* --------------------- sección "Etiquetas" (a mano) --------------------- */

  /** Revisa lo que escribió la pantalla; si falta algo, el mensaje dice qué */
  function customLabel(value: unknown): LabelData {
    const parsed = labelSchema.safeParse(value)
    if (!parsed.success)
      throw new Error(parsed.error.issues[0]?.message ?? 'No se puede imprimir esta etiqueta')
    return parsed.data
  }
  const customHtml = async (label: LabelData, copies: number): Promise<string> =>
    customLabelsHtml(
      label,
      copies,
      // Solo la del ID lleva el nombre del negocio
      label.kind === 'id' ? await businessName() : '',
      controller.labelSettings()
    )

  ipcMain.handle('chentel:custom-label-preview', async (_e, value: unknown) => {
    try {
      const [img] = await labelHtmlPngs([await customHtml(customLabel(value), 1)])
      return img ?? null
    } catch (err) {
      log.warn('[etiqueta] vista previa a mano:', errorMessage(err, 'sin detalle'))
      return null
    }
  })
  ipcMain.handle('chentel:print-custom-label', async (_e, value: unknown, copies?: number) => {
    try {
      const html = await customHtml(customLabel(value), Number(copies) || 1)
      // En las pruebas e2e no hay impresora: lo que se imprimiría se guarda en un PDF
      const fake = e2eDialogAnswer('PRINT')
      if (fake) return { ok: (await saveLabelHtmlPdf(html, '', fake)).ok }
      return await printLabelHtml(html, controller.labelPrinter(), controller.labelPrintMode())
    } catch (err) {
      log.error('[etiqueta] a mano:', err)
      return { ok: false, error: errorMessage(err, 'No se pudo imprimir la etiqueta.') }
    }
  })
  ipcMain.handle('chentel:save-custom-label-pdf', async (_e, value: unknown, copies?: number) => {
    try {
      const label = customLabel(value)
      return await saveLabelHtmlPdf(
        await customHtml(label, Number(copies) || 1),
        // Sin los símbolos que Windows no acepta en nombres de archivo
        labelTitle(label).replace(/[\\/:*?"<>|]/g, '-'),
        e2eDialogAnswer('SAVE')
      )
    } catch (err) {
      log.error('[etiqueta] PDF a mano:', err)
      return { ok: false, error: errorMessage(err, 'No se pudo guardar el PDF.') }
    }
  })

  ipcMain.handle('chentel:get-label-print-mode', () => controller.labelPrintMode())
  ipcMain.handle('chentel:set-label-print-mode', (_e, mode: unknown) => {
    if (!isLabelPrintMode(mode)) return { ok: false }
    controller.setLabelPrintMode(mode)
    return { ok: true }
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

  /** Base del programa anterior (Servicio.accdb) para traer sus clientes y notas. */
  ipcMain.handle('chentel:pick-legacy-file', async (e) => {
    const fake = e2eDialogAnswer('FILE')
    if (fake) return fake
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts: Electron.OpenDialogOptions = {
      title: 'Elegir la base del programa anterior',
      filters: [{ name: 'Base del programa anterior (Access)', extensions: ['accdb', 'mdb'] }],
      properties: ['openFile']
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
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

  /** Redes de esta PC y si Windows las tiene como "Públicas" (null fuera de Windows) */
  ipcMain.handle('chentel:network-profiles', () => getNetworkProfiles())

  /* --------------------------- actualizaciones --------------------------- */

  const updateInfo = (): { current: string; state: UpdateState } => ({
    current: app.getVersion(),
    state: updater.getState()
  })
  ipcMain.handle('chentel:update-info', () => updateInfo())
  ipcMain.handle('chentel:update-check', () => {
    updater.check()
    return updateInfo()
  })
  ipcMain.handle('chentel:update-install', () => updater.install())
  updater.on('state', () => broadcast('chentel:update-info', updateInfo()))

  controller.on('state', (state) => broadcast('chentel:connection', state))
  controller.on('event', (event) => broadcast('chentel:event', event))
  controller.on('info', (info) => broadcast('chentel:app-info', info))
}

/**
 * Solo en las pruebas automáticas (nunca en la app instalada): la ventana de
 * "Elegir archivo/carpeta" del sistema no se puede manejar desde la prueba, y no hay
 * impresora (PRINT: archivo PDF donde queda lo que se imprimiría).
 */
function e2eDialogAnswer(kind: 'FILE' | 'FOLDER' | 'SAVE' | 'PRINT'): string | null {
  if (process.env.CHENTEL_E2E !== '1' || app.isPackaged) return null
  return process.env[`CHENTEL_E2E_PICK_${kind}`] || null
}
