import fs from 'fs'
import { BrowserWindow, app, dialog } from 'electron'
import log from './logger'
import { isPrintCancel, labelPrintOptions, type LabelPrintMode } from './label-print'

/**
 * Lo que comparten todas las etiquetas de 3-1/2" × 1-1/8" (la del aparato y las de la
 * sección "Etiquetas"): imprimir, vista previa y PDF de una página ya dibujada.
 */
export const LABEL_WIDTH_IN = 3.5
export const LABEL_HEIGHT_IN = 1.125

export type PrintResult = { ok: true } | { ok: false; error?: string; cancelled?: boolean }

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

const dataUrl = (html: string): string => 'data:text/html;charset=utf-8,' + encodeURIComponent(html)

const WEB_PREFERENCES = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  // Solo para acomodar el tamaño de letra: la CSP de cada página deja correr nada más ese script
  javascript: true
}

async function withLabelWindow<T>(
  html: string,
  fn: (win: BrowserWindow) => Promise<T>
): Promise<T> {
  const win = new BrowserWindow({
    show: false,
    width: 400,
    height: 160,
    webPreferences: WEB_PREFERENCES
  })
  try {
    await win.loadURL(dataUrl(html))
    return await fn(win)
  } finally {
    win.destroy()
  }
}

/**
 * Imprime la página. Con impresora elegida en esta PC va directo (sin diálogo, para no
 * dar un paso más en el mostrador); si no, abre el diálogo del sistema.
 */
export function printLabelHtml(
  html: string,
  printer: string | null,
  mode: LabelPrintMode
): Promise<PrintResult> {
  return withLabelWindow(
    html,
    (win) =>
      new Promise<PrintResult>((resolve) => {
        win.webContents.print(labelPrintOptions(mode, printer), (success, reason) => {
          if (success) return resolve({ ok: true })
          if (isPrintCancel(reason)) return resolve({ ok: false, cancelled: true })
          log.warn('[etiqueta] No se imprimió:', reason)
          resolve({
            ok: false,
            error: printer
              ? `La impresora "${printer}" no responde: revisa que esté prendida, conectada y con etiquetas.`
              : `No se pudo imprimir (${reason || 'error desconocido'}).`
          })
        })
      })
  )
}

/**
 * Imágenes de cómo quedan (la misma página que se imprime), para verlas en pantalla sin
 * gastar etiquetas. Se dibujan 3 veces más grandes para que se lean bien. Una página por
 * imagen.
 */
export async function labelHtmlPngs(pages: string[]): Promise<string[]> {
  const zoom = 3
  const win = new BrowserWindow({
    show: false,
    width: Math.round(LABEL_WIDTH_IN * 96 * zoom),
    height: Math.round(LABEL_HEIGHT_IN * 96 * zoom),
    useContentSize: true,
    webPreferences: { ...WEB_PREFERENCES, zoomFactor: zoom }
  })
  try {
    const out: string[] = []
    for (const html of pages) {
      await win.loadURL(dataUrl(html))
      out.push((await win.webContents.capturePage()).toDataURL())
    }
    return out
  } finally {
    win.destroy()
  }
}

/** Guarda la página como PDF (una hoja por etiqueta), para probar sin la DYMO. */
export async function saveLabelHtmlPdf(
  html: string,
  suggestedName: string,
  targetPath?: string | null
): Promise<{ ok: boolean; path?: string }> {
  let file = targetPath ?? undefined
  if (!file) {
    const result = await dialog.showSaveDialog({
      title: 'Guardar etiquetas en PDF',
      defaultPath: `${app.getPath('documents')}/${suggestedName}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (result.canceled || !result.filePath) return { ok: false }
    file = result.filePath
  }
  const pdf = await withLabelWindow(html, (win) =>
    win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      pageSize: { width: LABEL_WIDTH_IN, height: LABEL_HEIGHT_IN },
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
  )
  fs.writeFileSync(file, pdf)
  return { ok: true, path: file }
}
