import fs from 'fs'
import { createHash } from 'crypto'
import { BrowserWindow, app, dialog } from 'electron'
import log from './logger'
import {
  DEFAULT_LABEL_SETTINGS,
  LABEL_LINE as LINE,
  LABEL_SIZES as SIZES,
  isPrintCancel,
  labelPrintOptions,
  maxLabelScale,
  type LabelDesign,
  type LabelPrintMode,
  type LabelSettings
} from './label-print'

/**
 * Etiqueta del aparato para la DYMO LabelWriter 450 Turbo (etiquetas 30252:
 * 3-1/2" × 1-1/8", acostada). Se pega al aparato para saber de quién es.
 *
 * Los tamaños de letra son fijos (el % de Configuración los cambia todos por
 * igual): la etiqueta de prueba, la vista previa y la de cada nota salen con el
 * mismo acomodo. Lo único que se ajusta solo es un renglón que no cabe a lo
 * ancho (un nombre muy largo se achica) y la falla, en máximo 2 líneas.
 * Solo negro (térmica).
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

/** Escala con la que de verdad se dibuja: la elegida, sin pasarse de lo que cabe */
function effectiveScale(settings: LabelSettings): number {
  return Math.min(settings.scale, maxLabelScale(settings.design, settings.margins)) / 100
}

/**
 * Achica lo que no cabe a lo ancho (clase "fit", hasta 60 %), el renglón de ID y
 * teléfono si juntos no caben, y la falla hasta que quepa en 2 líneas (hasta 75 %;
 * si aún no cabe, se corta con "…").
 */
const FIT_SCRIPT = `(function () {
  function size(el) { return parseFloat(getComputedStyle(el).fontSize); }
  function shrink(el, fits, minRatio) {
    var s = size(el), min = s * minRatio;
    for (var i = 0; i < 40 && !fits() && s > min; i++) {
      s = Math.max(min, s * 0.95);
      el.style.fontSize = s + 'px';
    }
  }
  document.querySelectorAll('.label').forEach(function (label) {
    label.querySelectorAll('.fit').forEach(function (el) {
      shrink(el, function () { return el.scrollWidth <= el.clientWidth + 0.5; }, 0.6);
    });
    var row = label.querySelector('.toprow');
    if (row && row.scrollWidth > row.clientWidth + 0.5) {
      var k = (row.clientWidth / row.scrollWidth) * 0.98;
      row.querySelectorAll('.code, .phone').forEach(function (el) {
        el.style.fontSize = size(el) * k + 'px';
      });
    }
    var defect = label.querySelector('.defect');
    if (defect) {
      defect.style.display = 'block';
      shrink(defect, function () {
        return defect.offsetHeight <= parseFloat(getComputedStyle(defect).lineHeight) * 2 + 1;
      }, 0.75);
      defect.style.display = '';
    }
    label.classList.add('ready');
  });
})();`
const FIT_HASH = createHash('sha256').update(FIT_SCRIPT).digest('base64')

const pt = (n: number, s: number): string => `${(n * s).toFixed(2)}pt`

function columnasHtml(l: DeviceLabel, business: string): string {
  const phone = escapeHtml(groupPhone(l.phone))
  return `<div class="head"><span class="biz">${business}</span><span>${escapeHtml(formatDate(l.date))}</span></div>
  <div class="body">
    <div class="left">
      <div class="code fit">${escapeHtml(l.code)}</div>
      ${phone ? `<div class="phone fit">${phone}</div>` : ''}
    </div>
    <div class="right">
      <div class="name fit">${escapeHtml(l.clientName)}</div>
      ${l.device ? `<div class="device fit">${escapeHtml(l.device)}</div>` : ''}
      ${l.defect ? `<div class="defect">${escapeHtml(l.defect)}</div>` : ''}
    </div>
  </div>`
}

function renglonesHtml(l: DeviceLabel, business: string): string {
  const phone = escapeHtml(groupPhone(l.phone))
  return `<div class="toprow">
    <span class="code">${escapeHtml(l.code)}</span>
    ${phone ? `<span class="phone">${phone}</span>` : ''}
  </div>
  <div class="name fit">${escapeHtml(l.clientName)}</div>
  ${l.device ? `<div class="device fit">${escapeHtml(l.device)}</div>` : ''}
  ${l.defect ? `<div class="defect">${escapeHtml(l.defect)}</div>` : ''}
  <div class="foot"><span>${business}</span><span>${escapeHtml(formatDate(l.date))}</span></div>`
}

function designCss(design: LabelDesign, s: number): string {
  if (design === 'columnas') {
    const z = SIZES.columnas
    return `
  .head { display: flex; justify-content: space-between; gap: 1em; font-size: ${pt(z.head, s)};
          line-height: ${LINE.normal}; font-weight: bold; letter-spacing: 0.05em; white-space: nowrap;
          overflow: hidden; border-bottom: 0.6pt solid #000; padding-bottom: 1pt; }
  .head .biz { overflow: hidden; text-overflow: ellipsis; }
  .body { flex: 1; min-height: 0; display: flex; align-items: stretch; gap: 0.07in; padding-top: 1.5pt; }
  .left { flex: none; max-width: 56%; display: flex; flex-direction: column; justify-content: center; }
  .code { font-family: "Arial Black", Arial, Helvetica, sans-serif; font-weight: 900;
          font-size: ${pt(z.code, s)}; line-height: ${LINE.tight}; letter-spacing: -0.01em; }
  .phone { font-size: ${pt(z.phone, s)}; line-height: ${LINE.normal}; font-weight: bold;
           letter-spacing: 0.02em; margin-top: 1.5pt; font-variant-numeric: tabular-nums; }
  .right { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center;
           border-left: 0.6pt solid #000; padding-left: 0.07in; }
  .name { font-size: ${pt(z.name, s)}; line-height: ${LINE.loose}; font-weight: bold; }
  .device { font-size: ${pt(z.device, s)}; line-height: ${LINE.loose}; }
  .defect { font-size: ${pt(z.defect, s)}; line-height: ${LINE.loose}; }`
  }
  const z = SIZES.renglones
  return `
  .box { justify-content: space-between; }
  .toprow { display: flex; align-items: baseline; justify-content: space-between; gap: 0.3em;
            white-space: nowrap; overflow: hidden; border-bottom: 0.75pt solid #000; padding-bottom: 1pt; }
  .code { font-family: "Arial Black", Arial, Helvetica, sans-serif; font-weight: 900;
          font-size: ${pt(z.code, s)}; line-height: ${LINE.tight}; letter-spacing: -0.01em; }
  .phone { font-size: ${pt(z.phone, s)}; line-height: ${LINE.tight}; font-weight: bold;
           letter-spacing: 0.02em; font-variant-numeric: tabular-nums; }
  .name { font-size: ${pt(z.name, s)}; line-height: ${LINE.normal}; font-weight: bold; }
  .device { font-size: ${pt(z.device, s)}; line-height: ${LINE.normal}; font-weight: bold; }
  .defect { font-size: ${pt(z.defect, s)}; line-height: ${LINE.normal}; }
  .foot { display: flex; justify-content: space-between; gap: 1em; font-size: ${pt(z.foot, s)};
          line-height: ${LINE.normal}; font-weight: bold; letter-spacing: 0.04em; white-space: nowrap;
          overflow: hidden; }`
}

export function labelsHtml(
  labels: DeviceLabel[],
  businessName: string,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
): string {
  const business = escapeHtml(businessName.toUpperCase())
  const s = effectiveScale(settings)
  const m = settings.margins
  const body = settings.design === 'columnas' ? columnasHtml : renglonesHtml
  const pages = labels
    .map(
      (l) =>
        `<section class="label${l.test ? ' test' : ''}"><div class="box">\n  ${body(l, business)}\n</div></section>`
    )
    .join('\n')
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${FIT_HASH}'">
<style>
  @page { size: ${WIDTH_IN}in ${HEIGHT_IN}in; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; }
  .label { width: ${WIDTH_IN}in; height: ${HEIGHT_IN}in; box-sizing: border-box; overflow: hidden;
           padding: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
           page-break-after: always; break-after: page; }
  .label:last-child { page-break-after: auto; break-after: auto; }
  .box { height: 100%; display: flex; flex-direction: column; overflow: hidden; }
  .test .box { outline: 0.75pt solid #000; outline-offset: -0.4pt; }
  .fit { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .defect { overflow: hidden; overflow-wrap: anywhere; display: -webkit-box;
            -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
${designCss(settings.design, s)}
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
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
): Promise<PrintResult> {
  if (labels.length === 0)
    return Promise.resolve({ ok: false, error: 'No hay etiquetas que imprimir' })
  return withLabelWindow(
    labelsHtml(labels, businessName, settings),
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
 * Imágenes de cómo quedan las etiquetas (la misma página que se imprime), para
 * verlas en pantalla sin gastar etiquetas. Se dibujan 3 veces más grandes para
 * que se lean bien. Una imagen por etiqueta.
 */
export async function labelPreviewPngs(
  labels: DeviceLabel[],
  businessName: string,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
): Promise<string[]> {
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
    const out: string[] = []
    for (const label of labels) {
      await win.loadURL(
        'data:text/html;charset=utf-8,' +
          encodeURIComponent(labelsHtml([label], businessName, settings))
      )
      out.push((await win.webContents.capturePage()).toDataURL())
    }
    return out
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
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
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
  const pdf = await withLabelWindow(labelsHtml(labels, businessName, settings), (win) =>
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

/** Etiqueta de prueba: datos de ejemplo y un marco en la orilla de lo que se imprime. */
export function sampleLabel(): DeviceLabel {
  return {
    code: 'ID-0000-A',
    clientName: 'ETIQUETA DE PRUEBA',
    phone: '0000000000',
    device: 'El marco debe verse completo',
    defect: 'Si un lado del marco no sale, sube el margen de ese lado.',
    date: new Date().toISOString(),
    test: true
  }
}
