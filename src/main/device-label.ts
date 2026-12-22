import fs from 'fs'
import { BrowserWindow, app, dialog } from 'electron'
import log from './logger'

/**
 * Etiqueta del aparato para la DYMO LabelWriter 450 Turbo (etiquetas 30252:
 * 3-1/2" × 1-1/8", acostada). Se pega al aparato para saber de quién es.
 * Lo más grande es el ID; después el teléfono. Solo negro (térmica directa).
 */
const WIDTH_IN = 3.5
const HEIGHT_IN = 1.125

export interface DeviceLabel {
  /** ID-1012 o ID-1012-A */
  code: string
  clientName: string
  phone: string | null
  device: string
  defect: string
  date: string
}

export type PrintResult = { ok: true } | { ok: false; error?: string; cancelled?: boolean }

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** 10 dígitos agrupados para leerlos rápido: 000 000 1003 */
export function groupPhone(phone: string | null): string {
  const d = (phone ?? '').replace(/\D/g, '')
  if (d.length !== 10) return phone ?? ''
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function labelsHtml(labels: DeviceLabel[], businessName: string): string {
  const header = escapeHtml(businessName.toUpperCase())
  const pages = labels
    .map(
      (l) => `<section class="label">
  <div class="top"><span>${header}</span><span>${escapeHtml(formatDate(l.date))}</span></div>
  <div class="body">
    <div class="left">
      <div class="code">${escapeHtml(l.code)}</div>
      <div class="phone">${escapeHtml(groupPhone(l.phone))}</div>
    </div>
    <div class="right">
      <div class="name">${escapeHtml(l.clientName)}</div>
      <div class="device">${escapeHtml(l.device)}</div>
      <div class="defect">${escapeHtml(l.defect)}</div>
    </div>
  </div>
</section>`
    )
    .join('\n')
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  @page { size: ${WIDTH_IN}in ${HEIGHT_IN}in; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; }
  .label { width: ${WIDTH_IN}in; height: ${HEIGHT_IN}in; box-sizing: border-box;
           padding: 0.05in 0.1in 0.06in; display: flex; flex-direction: column; overflow: hidden;
           page-break-after: always; break-after: page; }
  .label:last-child { page-break-after: auto; break-after: auto; }
  .top { display: flex; justify-content: space-between; font-size: 6.5pt; font-weight: bold;
         letter-spacing: 0.05em; border-bottom: 0.6pt solid #000; padding-bottom: 1pt; }
  .body { flex: 1; display: flex; gap: 0.08in; min-height: 0; padding-top: 2pt; }
  .left { flex: none; display: flex; flex-direction: column; justify-content: center; }
  .code { font-family: "Arial Black", Arial, Helvetica, sans-serif; font-weight: 900;
          font-size: 21pt; line-height: 1; letter-spacing: -0.01em; white-space: nowrap; }
  .phone { font-size: 13pt; font-weight: bold; line-height: 1.15; white-space: nowrap;
           margin-top: 2pt; letter-spacing: 0.02em; }
  .right { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center;
           border-left: 0.6pt solid #000; padding-left: 0.07in; }
  .name { font-size: 8.5pt; font-weight: bold; white-space: nowrap; overflow: hidden;
          text-overflow: ellipsis; }
  .device { font-size: 8pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .defect { font-size: 7pt; line-height: 1.15; overflow: hidden; display: -webkit-box;
            -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
</style></head><body>
${pages}
</body></html>`
}

async function withLabelWindow<T>(
  html: string,
  fn: (win: BrowserWindow) => Promise<T>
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
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    return await fn(win)
  } finally {
    win.destroy()
  }
}

/**
 * Imprime las etiquetas. Con impresora elegida en esta PC va directo (sin
 * diálogo, para no dar un paso más en el mostrador); si no, abre el diálogo
 * del sistema.
 */
export function printLabels(
  labels: DeviceLabel[],
  businessName: string,
  printer: string | null
): Promise<PrintResult> {
  if (labels.length === 0)
    return Promise.resolve({ ok: false, error: 'No hay etiquetas que imprimir' })
  return withLabelWindow(
    labelsHtml(labels, businessName),
    (win) =>
      new Promise<PrintResult>((resolve) => {
        win.webContents.print(
          {
            silent: !!printer,
            deviceName: printer ?? undefined,
            printBackground: false,
            margins: { marginType: 'none' },
            // En micras
            pageSize: { width: Math.round(WIDTH_IN * 25400), height: Math.round(HEIGHT_IN * 25400) }
          },
          (success, reason) => {
            if (success) return resolve({ ok: true })
            if (reason === 'cancelled') return resolve({ ok: false, cancelled: true })
            log.warn('[etiqueta] No se imprimió:', reason)
            resolve({
              ok: false,
              error: printer
                ? `La impresora "${printer}" no responde: revisa que esté prendida, conectada y con etiquetas.`
                : `No se pudo imprimir (${reason || 'error desconocido'}).`
            })
          }
        )
      })
  )
}

/** Guarda las etiquetas como PDF (una página por etiqueta), para probar sin la DYMO. */
export async function saveLabelsPdf(
  labels: DeviceLabel[],
  businessName: string,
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
  const pdf = await withLabelWindow(labelsHtml(labels, businessName), (win) =>
    win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      pageSize: { width: WIDTH_IN, height: HEIGHT_IN },
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
  )
  fs.writeFileSync(file, pdf)
  return { ok: true, path: file }
}

/* ------------------------------------------------------------------ */
/*  Datos de la nota → etiquetas                                       */
/* ------------------------------------------------------------------ */

interface NoteForLabel {
  ticketNumber: string
  date: string
  client: { name: string; phone: string | null }
  items: Array<{
    id: string
    letter: string
    deviceType: string | null
    brand: string
    model: string | null
    defect: string
  }>
}

export function labelsForNote(
  note: NoteForLabel,
  itemIds: string[] | null,
  copies: number
): DeviceLabel[] {
  const many = note.items.length > 1
  const chosen = itemIds ? note.items.filter((i) => itemIds.includes(i.id)) : note.items
  const n = Math.min(Math.max(1, Math.floor(copies) || 1), 10)
  const out: DeviceLabel[] = []
  for (const item of chosen) {
    const label: DeviceLabel = {
      code: many ? `${note.ticketNumber}-${item.letter}` : note.ticketNumber,
      clientName: note.client.name,
      phone: note.client.phone,
      device: [item.deviceType, item.brand, item.model].filter((v) => v && v.trim()).join(' '),
      defect: item.defect,
      date: note.date
    }
    for (let i = 0; i < n; i++) out.push(label)
  }
  return out
}

export const SAMPLE_LABEL: DeviceLabel = {
  code: 'ID-0000-A',
  clientName: 'Etiqueta de prueba',
  phone: '0000000000',
  device: 'Aparato Marca Modelo',
  defect: 'Si esto se lee completo y derecho, la impresora está bien configurada.',
  date: new Date().toISOString()
}
