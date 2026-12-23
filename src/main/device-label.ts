import fs from 'fs'
import { createHash } from 'crypto'
import { BrowserWindow, app, dialog } from 'electron'
import log from './logger'
import {
  DEFAULT_LABEL_MARGINS,
  labelPrintOptions,
  type LabelMargins,
  type LabelPrintMode
} from './label-print'

/**
 * Etiqueta del aparato para la DYMO LabelWriter 450 Turbo (etiquetas 30252:
 * 3-1/2" × 1-1/8", acostada). Se pega al aparato para saber de quién es.
 *
 * Renglones a todo lo ancho: ID y teléfono, nombre, aparato, falla (hasta 2
 * líneas) y abajo, chiquito, el taller y la fecha. El tamaño de cada renglón se
 * calcula según lo que diga (un script en la etiqueta): todo lo más grande que
 * quepa, el ID siempre lo más grande, sin espacio muerto. Solo negro (térmica).
 */
const WIDTH_IN = 3.5
const HEIGHT_IN = 1.125
/** Arriba y abajo casi no se pierde nada en la DYMO */
const TOP_MM = 1
const BOTTOM_MM = 1

export interface DeviceLabel {
  /** ID-1012 o ID-1012-A */
  code: string
  clientName: string
  phone: string | null
  device: string
  defect: string
  date: string
  /** Etiqueta de prueba: dibuja un marco en la orilla del área que se imprime */
  test?: boolean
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

/**
 * Acomoda el tamaño de letra: busca la escala más grande con la que todo cabe a lo
 * alto; cada renglón se encoge si no cabe a lo ancho; la falla, en máximo 2 líneas.
 * data-base = tamaño de referencia en pt; data-max = lo más grande que puede llegar.
 */
const FIT_SCRIPT = `(function () {
  var PT = 96 / 72;
  function px(el) { return parseFloat(el.style.fontSize) || 0; }
  document.querySelectorAll('.label').forEach(function (label) {
    var box = label.querySelector('.box');
    var parts = [].slice.call(box.querySelectorAll('[data-base]'));
    var top = box.querySelector('.top');
    var defect = box.querySelector('.defect');
    function used() {
      var h = 0;
      [].forEach.call(box.children, function (c) { h += c.offsetHeight; });
      return h;
    }
    function apply(s) {
      parts.forEach(function (el) {
        var size = Math.min(parseFloat(el.dataset.base) * s, parseFloat(el.dataset.max));
        el.style.fontSize = size * PT + 'px';
      });
      if (top && top.scrollWidth > top.clientWidth + 0.5) {
        var k = (top.clientWidth / top.scrollWidth) * 0.98;
        top.querySelectorAll('[data-base]').forEach(function (el) {
          el.style.fontSize = px(el) * k + 'px';
        });
      }
      box.querySelectorAll('.line').forEach(function (el) {
        for (var i = 0; i < 3 && el.scrollWidth > el.clientWidth + 0.5; i++)
          el.style.fontSize = (px(el) * el.clientWidth / el.scrollWidth) * 0.98 + 'px';
      });
      if (defect) {
        for (var j = 0; j < 30; j++) {
          var lh = parseFloat(getComputedStyle(defect).lineHeight);
          if (defect.scrollHeight <= lh * 2 + 1) break;
          defect.style.fontSize = px(defect) * 0.94 + 'px';
        }
      }
      return used() <= box.clientHeight + 0.5;
    }
    var lo = 0.25, hi = 3;
    for (var i = 0; i < 16; i++) {
      var mid = (lo + hi) / 2;
      if (apply(mid)) lo = mid; else hi = mid;
    }
    apply(lo);
    label.classList.add('ready');
  });
})();`
const FIT_HASH = createHash('sha256').update(FIT_SCRIPT).digest('base64')

export function labelsHtml(
  labels: DeviceLabel[],
  businessName: string,
  margins: LabelMargins = DEFAULT_LABEL_MARGINS
): string {
  const business = escapeHtml(businessName.toUpperCase())
  const pages = labels
    .map((l) => {
      const phone = escapeHtml(groupPhone(l.phone))
      return `<section class="label${l.test ? ' test' : ''}"><div class="box">
  <div class="top">
    <span class="code" data-base="30" data-max="40">${escapeHtml(l.code)}</span>
    ${phone ? `<span class="phone" data-base="19" data-max="26">${phone}</span>` : ''}
  </div>
  <div class="line name" data-base="13" data-max="18">${escapeHtml(l.clientName)}</div>
  ${l.device ? `<div class="line device" data-base="12" data-max="16">${escapeHtml(l.device)}</div>` : ''}
  ${l.defect ? `<div class="defect" data-base="10.5" data-max="14">${escapeHtml(l.defect)}</div>` : ''}
  <div class="foot"><span>${business}</span><span>${escapeHtml(formatDate(l.date))}</span></div>
</div></section>`
    })
    .join('\n')
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${FIT_HASH}'">
<style>
  @page { size: ${WIDTH_IN}in ${HEIGHT_IN}in; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; }
  .label { width: ${WIDTH_IN}in; height: ${HEIGHT_IN}in; box-sizing: border-box; overflow: hidden;
           padding: ${TOP_MM}mm ${margins.right}mm ${BOTTOM_MM}mm ${margins.left}mm;
           page-break-after: always; break-after: page; }
  .label:last-child { page-break-after: auto; break-after: auto; }
  .box { height: 100%; display: flex; flex-direction: column; justify-content: space-between;
         overflow: hidden; }
  .test .box { outline: 0.75pt solid #000; outline-offset: -0.4pt; }
  .top { display: flex; align-items: baseline; justify-content: space-between; gap: 0.3em;
         white-space: nowrap; overflow: hidden; border-bottom: 0.75pt solid #000; }
  .code { font-family: "Arial Black", Arial, Helvetica, sans-serif; font-weight: 900;
          line-height: 1; letter-spacing: -0.01em; }
  .phone { font-weight: bold; line-height: 1; letter-spacing: 0.02em;
           font-variant-numeric: tabular-nums; }
  .line { white-space: nowrap; overflow: hidden; line-height: 1.1; }
  .name { font-weight: bold; }
  .device { font-weight: bold; }
  .defect { line-height: 1.1; overflow: hidden; overflow-wrap: anywhere; }
  .foot { display: flex; justify-content: space-between; gap: 1em; font-size: 5.5pt;
          line-height: 1.1; font-weight: bold; letter-spacing: 0.04em; white-space: nowrap;
          overflow: hidden; }
</style></head><body>
${pages}
<script>${FIT_SCRIPT}</script>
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
      // Solo para acomodar el tamaño de letra: la CSP deja correr nada más ese script
      javascript: true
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
  printer: string | null,
  mode: LabelPrintMode,
  margins: LabelMargins = DEFAULT_LABEL_MARGINS
): Promise<PrintResult> {
  if (labels.length === 0)
    return Promise.resolve({ ok: false, error: 'No hay etiquetas que imprimir' })
  return withLabelWindow(
    labelsHtml(labels, businessName, margins),
    (win) =>
      new Promise<PrintResult>((resolve) => {
        win.webContents.print(labelPrintOptions(mode, printer), (success, reason) => {
          if (success) return resolve({ ok: true })
          if (reason === 'cancelled') return resolve({ ok: false, cancelled: true })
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
 * Imagen de cómo queda la etiqueta (para verla en Configuración sin gastar
 * etiquetas). Se dibuja 3 veces más grande para que se lea bien en pantalla.
 */
export async function labelPreviewPng(
  label: DeviceLabel,
  businessName: string,
  margins: LabelMargins = DEFAULT_LABEL_MARGINS
): Promise<string> {
  const zoom = 3
  const win = new BrowserWindow({
    show: false,
    width: Math.round(WIDTH_IN * 96 * zoom),
    height: Math.round(HEIGHT_IN * 96 * zoom),
    useContentSize: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: true,
      zoomFactor: zoom
    }
  })
  try {
    await win.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(labelsHtml([label], businessName, margins))
    )
    const image = await win.webContents.capturePage()
    return image.toDataURL()
  } finally {
    win.destroy()
  }
}

/** Guarda las etiquetas como PDF (una página por etiqueta), para probar sin la DYMO. */
export async function saveLabelsPdf(
  labels: DeviceLabel[],
  businessName: string,
  suggestedName: string,
  targetPath?: string | null,
  margins: LabelMargins = DEFAULT_LABEL_MARGINS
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
  const pdf = await withLabelWindow(labelsHtml(labels, businessName, margins), (win) =>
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
  contactPhone?: string | null
  clientName?: string | null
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
      clientName: note.clientName || note.client.name,
      phone: note.contactPhone || note.client.phone,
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
  clientName: 'ETIQUETA DE PRUEBA',
  phone: '0000000000',
  device: 'DEBE VERSE EL MARCO COMPLETO',
  defect: 'Si el marco se corta de un lado, sube el margen de ese lado en Configuración.',
  date: new Date().toISOString(),
  test: true
}
