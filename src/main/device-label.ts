import { createHash } from 'crypto'
import {
  DEFAULT_LABEL_SETTINGS,
  LABEL_LINE as LINE,
  LABEL_SIZES as SIZES,
  maxLabelScale,
  type LabelDesign,
  type LabelPrintMode,
  type LabelSettings
} from './label-print'
import {
  LABEL_HEIGHT_IN as HEIGHT_IN,
  LABEL_WIDTH_IN as WIDTH_IN,
  escapeHtml,
  labelHtmlPngs,
  printLabelHtml,
  saveLabelHtmlPdf,
  type PrintResult
} from './label-output'

/**
 * Etiqueta del aparato para la DYMO LabelWriter 450 Turbo (etiquetas 30252:
 * 3-1/2" × 1-1/8", acostada). Se pega al aparato para saber de quién es.
 *
 * Los tamaños de letra son fijos (el % de Configuración los cambia todos por
 * igual): la etiqueta de prueba, la vista previa y la de cada nota salen con el
 * mismo acomodo. Lo único que se ajusta solo es un renglón que no cabe a lo
 * ancho (un nombre muy largo se achica) y la falla, en máximo 2 líneas (si ni
 * achicada cabe, se quita).
 * Solo negro (térmica).
 */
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
 * si aún no cabe, no sale: la etiqueta queda con nombre y equipo, sin falla cortada).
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
      var twoLines = function () {
        return defect.offsetHeight <= parseFloat(getComputedStyle(defect).lineHeight) * 2 + 1;
      };
      shrink(defect, twoLines, 0.75);
      // Muy larga: mejor que no salga a que salga cortada (quedan nombre y equipo)
      if (twoLines()) defect.style.display = '';
      else defect.remove();
    }
    label.classList.add('ready');
  });
})();`
const FIT_HASH = createHash('sha256').update(FIT_SCRIPT).digest('base64')

const pt = (n: number, s: number): string => `${(n * s).toFixed(2)}pt`

function columnasHtml(l: DeviceLabel, business: string): string {
  const phone = escapeHtml(groupPhone(l.phone))
  // Hecha a mano puede traer solo el ID: sin nombre, aparato ni falla no hay columna derecha
  const right = `${l.clientName ? `<div class="name fit">${escapeHtml(l.clientName)}</div>` : ''}
      ${l.device ? `<div class="device fit">${escapeHtml(l.device)}</div>` : ''}
      ${l.defect ? `<div class="defect">${escapeHtml(l.defect)}</div>` : ''}`
  return `<div class="head"><span class="biz">${business}</span><span>${escapeHtml(formatDate(l.date))}</span></div>
  <div class="body">
    <div class="left">
      <div class="code fit">${escapeHtml(l.code)}</div>
      ${phone ? `<div class="phone fit">${phone}</div>` : ''}
    </div>
    ${right.trim() ? `<div class="right">${right}</div>` : ''}
  </div>`
}

function renglonesHtml(l: DeviceLabel, business: string): string {
  const phone = escapeHtml(groupPhone(l.phone))
  return `<div class="toprow">
    <span class="code">${escapeHtml(l.code)}</span>
    ${phone ? `<span class="phone">${phone}</span>` : ''}
  </div>
  ${l.clientName ? `<div class="name fit">${escapeHtml(l.clientName)}</div>` : ''}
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

/** Imprime las etiquetas (directo si esta PC tiene impresora elegida; si no, con el diálogo). */
export function printLabels(
  labels: DeviceLabel[],
  businessName: string,
  printer: string | null,
  mode: LabelPrintMode,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
): Promise<PrintResult> {
  if (labels.length === 0)
    return Promise.resolve({ ok: false, error: 'No hay etiquetas que imprimir' })
  return printLabelHtml(labelsHtml(labels, businessName, settings), printer, mode)
}

/** Imágenes de cómo quedan las etiquetas, una por etiqueta. */
export function labelPreviewPngs(
  labels: DeviceLabel[],
  businessName: string,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
): Promise<string[]> {
  return labelHtmlPngs(labels.map((label) => labelsHtml([label], businessName, settings)))
}

/** Guarda las etiquetas como PDF (una página por etiqueta), para probar sin la DYMO. */
export function saveLabelsPdf(
  labels: DeviceLabel[],
  businessName: string,
  suggestedName: string,
  targetPath?: string | null,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
): Promise<{ ok: boolean; path?: string }> {
  return saveLabelHtmlPdf(labelsHtml(labels, businessName, settings), suggestedName, targetPath)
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
