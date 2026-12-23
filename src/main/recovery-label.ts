import fs from 'fs'
import { BrowserWindow, dialog, app } from 'electron'
import log from './logger'
import {
  DEFAULT_LABEL_MARGINS,
  isPrintCancel,
  labelPrintOptions,
  type LabelMargins,
  type LabelPrintMode
} from './label-print'

/**
 * Etiqueta del código de recuperación para la DYMO LabelWriter 450 Turbo con
 * etiquetas de dirección 30252: 3-1/2" × 1-1/8" (89 × 28.6 mm), acostada.
 */
const WIDTH_IN = 3.5
const HEIGHT_IN = 1.125

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

function labelHtml(code: string, businessName: string, margins: LabelMargins): string {
  const groups = code.split('-')
  const line1 = groups.slice(0, 2).join('-')
  const line2 = groups.slice(2).join('-')
  const date = new Date().toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  @page { size: ${WIDTH_IN}in ${HEIGHT_IN}in; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body { width: ${WIDTH_IN}in; height: ${HEIGHT_IN}in; box-sizing: border-box;
         padding: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm; font-family: Arial, Helvetica, sans-serif; color: #000;
         display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
  .title { font-size: 6.5pt; font-weight: bold; letter-spacing: 0.04em; white-space: nowrap;
           overflow: hidden; text-overflow: ellipsis; }
  .code { font-family: "Courier New", Courier, monospace; font-size: 17pt; font-weight: bold;
          line-height: 1.05; letter-spacing: 0.06em; text-align: center; }
  .foot { font-size: 5.5pt; white-space: nowrap; overflow: hidden; }
</style></head><body>
  <div class="title">CÓDIGO DE RECUPERACIÓN · ${escapeHtml(businessName)}</div>
  <div class="code">${escapeHtml(line1)}<br>${escapeHtml(line2)}</div>
  <div class="foot">Guárdala en un lugar seguro. Sirve para cambiar el PIN y abrir respaldos. ${escapeHtml(date)}</div>
</body></html>`
}

async function withLabelWindow<T>(
  code: string,
  businessName: string,
  fn: (win: BrowserWindow) => Promise<T>,
  margins: LabelMargins = DEFAULT_LABEL_MARGINS
): Promise<T> {
  const win = new BrowserWindow({
    show: false,
    width: 400,
    height: 160,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false
    }
  })
  try {
    await win.loadURL(
      'data:text/html;charset=utf-8,' + encodeURIComponent(labelHtml(code, businessName, margins))
    )
    return await fn(win)
  } finally {
    win.destroy()
  }
}

/** Abre el diálogo de impresión del sistema (ahí se elige la DYMO). */
export function printRecoveryLabel(
  code: string,
  businessName: string,
  mode: LabelPrintMode,
  margins: LabelMargins = DEFAULT_LABEL_MARGINS
): Promise<{ ok: boolean; error?: string }> {
  return withLabelWindow(
    code,
    businessName,
    (win) =>
      new Promise((resolve) => {
        // Siempre con el diálogo del sistema (es un secreto: que se vea a dónde va)
        win.webContents.print(labelPrintOptions(mode, null), (success, reason) => {
          if (!success && !isPrintCancel(reason)) log.warn('[etiqueta] No se imprimió:', reason)
          resolve(
            success
              ? { ok: true }
              : {
                  ok: false,
                  // Sin motivo también se avisa: si no, la pantalla no decía nada
                  error: isPrintCancel(reason) ? undefined : reason || 'error desconocido'
                }
          )
        })
      }),
    margins
  )
}

/** Guarda la etiqueta como PDF (para imprimirla en otra computadora). */
export async function saveRecoveryPdf(
  code: string,
  businessName: string,
  targetPath?: string
): Promise<{ ok: boolean; path?: string }> {
  let file = targetPath
  if (!file) {
    const result = await dialog.showSaveDialog({
      title: 'Guardar la hoja de recuperación',
      defaultPath: `${app.getPath('documents')}/Codigo de recuperacion Chentel.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (result.canceled || !result.filePath) return { ok: false }
    file = result.filePath
  }
  const pdf = await withLabelWindow(code, businessName, (win) =>
    win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      // En pulgadas
      pageSize: { width: WIDTH_IN, height: HEIGHT_IN },
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
  )
  fs.writeFileSync(file, pdf)
  return { ok: true, path: file }
}
