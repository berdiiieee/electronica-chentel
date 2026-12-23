import { createHash } from 'crypto'
import type { LabelData } from '../../server/src/lib/label-data'
import { groupPhone, labelsHtml, type DeviceLabel } from './device-label'
import { LABEL_HEIGHT_IN, LABEL_WIDTH_IN, escapeHtml } from './label-output'
import { DEFAULT_LABEL_SETTINGS, type LabelSettings } from './label-print'
import { labelPrice, laptopLines } from './label-text'

/**
 * Las etiquetas de la sección "Etiquetas" en el mismo rollo de 28×89 mm: precio, laptop /
 * PC, hotspot, ID a mano (igual a la de la nota) y texto libre.
 *
 * A diferencia de la del aparato, aquí la letra crece hasta llenar la etiqueta: se pidió
 * "lo más grande posible". Usan los márgenes de esta PC; el diseño y el % de letra de
 * Configuración son solo de la etiqueta del aparato (y del ID a mano).
 */

export const MAX_LABEL_COPIES = 20

/*
 * Acomodo: cada texto empieza en su tamaño más grande y se achica lo necesario.
 *  - .w  no se pasa de ancho (sus renglones van en .l, sin cortarse)
 *  - .h  lo de adentro no se pasa de alto (se achica todo por igual)
 *  - .wrap  texto que sí puede pasar de renglón: el tamaño más grande que quepa
 * El ancho de un texto es proporcional a su letra, así que basta una cuenta.
 */
const FIT_SCRIPT = `(function () {
  function size(el) { return parseFloat(getComputedStyle(el).fontSize); }
  function set(el, px) { el.style.fontSize = px + 'px'; }
  document.querySelectorAll('.w').forEach(function (el) {
    var widest = 0;
    el.querySelectorAll('.l').forEach(function (l) {
      widest = Math.max(widest, l.getBoundingClientRect().width);
    });
    var room = el.getBoundingClientRect().width;
    // Un modelo largo pasa a dos renglones en lugar de quedar más chico que los detalles
    if (el.classList.contains('model') && room / widest < 0.6) {
      el.classList.add('two');
      set(el, size(el) * 0.6);
      return;
    }
    if (widest > room) set(el, size(el) * (room / widest) * 0.985);
  });
  document.querySelectorAll('.h').forEach(function (box) {
    var room = box.getBoundingClientRect().height;
    var used = box.firstElementChild.getBoundingClientRect().height;
    if (used <= room) return;
    box.querySelectorAll('.w').forEach(function (el) { set(el, size(el) * (room / used) * 0.985); });
  });
  document.querySelectorAll('.wrap').forEach(function (el) {
    var box = el.parentElement;
    var lo = size(el) / 12, hi = size(el);
    for (var i = 0; i < 14; i++) {
      var mid = (lo + hi) / 2;
      set(el, mid);
      if (el.scrollWidth <= box.clientWidth && el.offsetHeight <= box.clientHeight) lo = mid;
      else hi = mid;
    }
    set(el, lo);
  });
})();`
const FIT_HASH = createHash('sha256').update(FIT_SCRIPT).digest('base64')

const CSS = `
  .full { height: 100%; display: flex; align-items: center; justify-content: center; }
  .full > * { width: 100%; }
  .w { overflow: visible; }
  .l { display: inline-block; white-space: nowrap; }
  .big { font-family: "Arial Black", Arial, Helvetica, sans-serif; font-weight: 900;
         line-height: 1; letter-spacing: -0.02em; text-align: center; }
  /* El "$" baja más que los números: se sube tantito para no acercarse a la orilla */
  .big .l { position: relative; top: -0.06em; }
  .cols { height: 100%; display: flex; align-items: stretch; gap: 0.08in; }
  .specs { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; justify-content: center; }
  .specs .in { line-height: 1.18; }
  .model { font-size: 25pt; font-weight: bold; }
  .two .l { display: block; white-space: normal; overflow-wrap: anywhere; line-height: 1.05; }
  .detail { font-size: 17pt; }
  .amount { flex: none; width: 43%; display: flex; align-items: center; border-left: 0.75pt solid #000;
            padding-left: 0.08in; box-sizing: border-box; }
  .amount .w { width: 100%; font-size: 44pt; }
  .rows { height: 100%; display: flex; flex-direction: column; justify-content: center; }
  .rows .row { display: flex; align-items: center; gap: 0.09in; line-height: 1.2; }
  .rows .tag { flex: none; width: 0.62in; font-size: 10.5pt; font-weight: bold; }
  .rows .w { flex: 1; min-width: 0; font-size: 27pt; font-weight: bold; }
  /* Letra que distingue 0 de O y 1 de l: es la que el cliente va a copiar */
  .code { font-family: Consolas, Menlo, "Courier New", monospace; }
  .free { height: 100%; display: flex; align-items: center; justify-content: center; }
  .wrap { width: 100%; font-size: 64pt; line-height: 1.12; font-weight: bold; text-align: center;
          white-space: pre-wrap; }`

const line = (text: string): string => `<span class="l">${escapeHtml(text)}</span>`

function bodyHtml(label: Exclude<LabelData, { kind: 'id' }>): string {
  switch (label.kind) {
    case 'price':
      return `<div class="full"><div class="w big" style="font-size:76pt">${line(labelPrice(label.price ?? 0))}</div></div>`
    case 'laptop': {
      const details = laptopLines(label)
      const price = label.price ? labelPrice(label.price) : null
      if (!label.model && details.length === 0 && price)
        return bodyHtml({ kind: 'price', price: label.price })
      const model = label.model ? `<div class="w model">${line(label.model)}</div>` : ''
      const rest = details.length
        ? `<div class="w detail">${details.map((d) => `<div>${line(d)}</div>`).join('')}</div>`
        : ''
      return `<div class="cols"><div class="specs h"><div class="in">${model}${rest}</div></div>${
        price ? `<div class="amount"><div class="w big">${line(price)}</div></div>` : ''
      }</div>`
    }
    case 'hotspot': {
      const rows: Array<[string, string, string]> = []
      if (label.number) rows.push(['Número', groupPhone(label.number), ''])
      if (label.network) rows.push(['Red', label.network, ''])
      if (label.password) rows.push(['Clave', label.password, ' code'])
      return `<div class="rows h"><div>${rows
        .map(
          ([tag, value, cls]) =>
            `<div class="row"><span class="tag">${tag}:</span><div class="w${cls}">${line(value)}</div></div>`
        )
        .join('')}</div></div>`
    }
    case 'text':
      return `<div class="free"><div class="wrap">${escapeHtml(label.text)}</div></div>`
  }
}

/** La del ID a mano usa el mismo dibujo que la de la nota */
function asDeviceLabel(label: Extract<LabelData, { kind: 'id' }>): DeviceLabel {
  return {
    code: label.code,
    clientName: label.clientName ?? '',
    phone: label.phone,
    device: label.device ?? '',
    defect: label.defect ?? '',
    // A mediodía: si no, por la zona horaria saldría el día anterior
    date: label.date ? `${label.date}T12:00:00` : ''
  }
}

export function customLabelsHtml(
  label: LabelData,
  copies: number,
  businessName: string,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS
): string {
  const n = Math.min(Math.max(1, Math.floor(copies) || 1), MAX_LABEL_COPIES)
  if (label.kind === 'id')
    return labelsHtml(Array<DeviceLabel>(n).fill(asDeviceLabel(label)), businessName, settings)
  const m = settings.margins
  const page = `<section class="label">${bodyHtml(label)}</section>`
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${FIT_HASH}'">
<style>
  @page { size: ${LABEL_WIDTH_IN}in ${LABEL_HEIGHT_IN}in; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; }
  .label { width: ${LABEL_WIDTH_IN}in; height: ${LABEL_HEIGHT_IN}in; box-sizing: border-box; overflow: hidden;
           padding: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
           page-break-after: always; break-after: page; }
  .label:last-of-type { page-break-after: auto; break-after: auto; }
${CSS}
</style></head><body>
${Array<string>(n).fill(page).join('\n')}
<script>${FIT_SCRIPT}</script>
</body></html>`
}
