import type { Product } from '@/types'
import { formatMoney, formatPhone } from './format'
import { specsFromText } from './label-specs'
import { todayInput } from './products'

/** Una etiqueta como la recibe el programa para dibujarla e imprimirla */
export type LabelDraft = Parameters<typeof window.chentel.printCustomLabel>[0]
export type LabelKind = LabelDraft['kind']

/** Las últimas impresas (GET /labels) */
export interface SavedLabel {
  id: string
  printedAt: string
  label: LabelDraft
}

/** Un aparato de una nota, como sale en su etiqueta (GET /labels/note?code=1012) */
export interface NoteLabel {
  code: string
  clientName: string
  phone: string | null
  device: string
  defect: string
  /** Cuándo se recibió */
  date: string
}

export const LABEL_KIND_NAME: Record<LabelKind, string> = {
  price: 'Precio',
  laptop: 'Laptop / PC',
  hotspot: 'Hotspot',
  id: 'ID',
  text: 'Texto libre'
}

export const MAX_COPIES = 20
export const MAX_TEXT_LINES = 3
/** Lo más que acepta cada dato de la etiqueta de ID (igual que en server/src/lib/label-data.ts) */
export const ID_MAX = { code: 20, phone: 20, clientName: 80, device: 80, defect: 200 } as const

/** Lo escrito en la pantalla. Cada tipo guarda lo suyo: cambiar de uno a otro no borra nada. */
export interface LabelForms {
  price: { price: string }
  laptop: { model: string; cpu: string; ram: string; storage: string; os: string; price: string }
  hotspot: { number: string; network: string; password: string }
  id: {
    code: string
    phone: string
    clientName: string
    device: string
    defect: string
    date: string
  }
  text: { text: string }
}

export function emptyForms(): LabelForms {
  return {
    price: { price: '' },
    laptop: { model: '', cpu: '', ram: '', storage: '', os: '', price: '' },
    hotspot: { number: '', network: '', password: '' },
    id: { code: '', phone: '', clientName: '', device: '', defect: '', date: todayInput() },
    text: { text: '' }
  }
}

const filled = (v: string): boolean => v.trim() !== ''
const priceOk = (v: string): boolean => Number(v) > 0

/** La etiqueta lista para imprimir, o lo único que le falta (casi todo es opcional). */
export function buildLabel(
  kind: LabelKind,
  forms: LabelForms
): { label: LabelDraft; missing: null } | { label: null; missing: string } {
  const missing = (what: string): { label: null; missing: string } => ({
    label: null,
    missing: what
  })
  switch (kind) {
    case 'price':
      if (!priceOk(forms.price.price)) return missing('el precio')
      return { label: { kind, ...forms.price }, missing: null }
    case 'laptop': {
      const f = forms.laptop
      const details = [f.model, f.cpu, f.ram, f.storage, f.os].some(filled)
      if (!details && !priceOk(f.price)) return missing('al menos un dato')
      return { label: { kind, ...f }, missing: null }
    }
    case 'hotspot':
      if (!Object.values(forms.hotspot).some(filled)) return missing('al menos un dato')
      return { label: { kind, ...forms.hotspot }, missing: null }
    case 'id':
      if (!filled(forms.id.code)) return missing('el ID')
      return { label: { kind, ...forms.id }, missing: null }
    case 'text':
      if (!filled(forms.text.text)) return missing('el texto')
      return { label: { kind, ...forms.text }, missing: null }
  }
}

/** Pone una etiqueta guardada en los campos, para cambiarle algo e imprimirla. */
export function formsWith(forms: LabelForms, label: LabelDraft): LabelForms {
  const values: Record<string, string> = {}
  for (const [k, v] of Object.entries(label))
    if (k !== 'kind') values[k] = v === null || v === undefined ? '' : String(v)
  return { ...forms, [label.kind]: { ...emptyForms()[label.kind], ...values } }
}

/* --------------------------- ID de nota --------------------------- */

/** Los datos de una nota en los campos de la etiqueta de ID. */
export function idFormFrom(note: NoteLabel): LabelForms['id'] {
  return {
    code: note.code.slice(0, ID_MAX.code),
    phone: note.phone ? formatPhone(note.phone).slice(0, ID_MAX.phone) : '',
    clientName: note.clientName.slice(0, ID_MAX.clientName),
    device: note.device.slice(0, ID_MAX.device),
    defect: note.defect.slice(0, ID_MAX.defect),
    date: todayInput(new Date(note.date))
  }
}

/** "ID-1012-A" y "1012" son el mismo aparato; "1012-B" y "1013", no. */
function isSameItem(code: string, noteCode: string): boolean {
  const parts = (text: string): [number, string] => {
    const m = /(\d+)\s*-?\s*([a-z]?)\s*$/i.exec(text)
    return m ? [Number(m[1]), m[2].toUpperCase()] : [NaN, '']
  }
  const [number, letter] = parts(code)
  const [noteNumber, noteLetter] = parts(noteCode)
  return number === noteNumber && (letter === '' || letter === noteLetter)
}

/**
 * Cambia el ID. Si ya no es el del aparato con el que se llenaron los datos, esos se quitan (lo
 * escrito a mano se queda): si no, saldría el ID de un equipo con los datos de otro.
 */
export function withIdCode(
  form: LabelForms['id'],
  code: string,
  filledWith: NoteLabel | null
): LabelForms['id'] {
  const next = { ...form, code }
  if (!filledWith || isSameItem(code, filledWith.code)) return next
  const filled = idFormFrom(filledWith)
  const blank = emptyForms().id
  for (const key of ['phone', 'clientName', 'device', 'defect', 'date'] as const)
    if (form[key] === filled[key]) next[key] = blank[key]
  return next
}

/* ------------------------- Mis productos ------------------------- */

/** Datos del producto en los campos de precio y de laptop (lo que no tiene, se propone). */
export function formsFromProduct(forms: LabelForms, p: Product): LabelForms {
  const guess = specsFromText(p.description)
  const price = p.expectedPrice === null ? '' : String(p.expectedPrice)
  return {
    ...forms,
    price: { price },
    laptop: {
      model: p.shortName ?? guess.shortName,
      cpu: p.cpu ?? guess.cpu,
      ram: p.ram ?? guess.ram,
      storage: p.storage ?? guess.storage,
      os: p.os ?? guess.os,
      price
    }
  }
}

type ProductPatch = Partial<
  Pick<Product, 'shortName' | 'cpu' | 'ram' | 'storage' | 'os' | 'expectedPrice'>
>

/**
 * Lo que dice la etiqueta y no tiene el producto, para ofrecer guardarlo. Vaciar un campo
 * de la etiqueta no propone borrarlo del producto: a veces solo es para que quepa.
 */
export function productChanges(
  p: Product,
  kind: LabelKind,
  forms: LabelForms
): { patch: ProductPatch; names: string[] } {
  const patch: ProductPatch = {}
  const names: string[] = []
  if (kind === 'laptop') {
    const f = forms.laptop
    const fields = [
      ['shortName', f.model, 'modelo'],
      ['cpu', f.cpu, 'procesador'],
      ['ram', f.ram, 'RAM'],
      ['storage', f.storage, 'SSD'],
      ['os', f.os, 'sistema']
    ] as const
    for (const [key, value, name] of fields) {
      const v = value.trim()
      if (!v || v === (p[key] ?? '')) continue
      patch[key] = v
      names.push(name)
    }
  }
  const price = kind === 'laptop' ? forms.laptop.price : forms.price.price
  if ((kind === 'laptop' || kind === 'price') && priceOk(price)) {
    const n = Number(price)
    if (n !== p.expectedPrice) {
      patch.expectedPrice = n
      names.push(`precio de venta (${formatMoney(n)})`)
    }
  }
  return { patch, names }
}

/** Productos que todavía se pueden vender, con un nombre distinto para cada uno. */
export function productOptions(products: Product[]): Map<string, Product> {
  const out = new Map<string, Product>()
  for (const p of products) {
    if (p.quantity < 1 || (p.status !== 'for_sale' && p.status !== 'in_progress')) continue
    const base = p.expectedPrice
      ? `${p.description} · ${formatMoney(p.expectedPrice)}`
      : p.description
    let name = base
    for (let i = 2; out.has(name); i++) name = `${base} (${i})`
    out.set(name, p)
  }
  return out
}

/* ----------------------- Últimas etiquetas ----------------------- */

/** Una guardada en dos renglones: lo principal y lo demás. */
export function labelSummary(label: LabelDraft): {
  title: string
  detail: string
  /** Va aparte: se muestra con letra que distingue 0 de O y 1 de l */
  password?: string
} {
  const join = (parts: (string | null | false | undefined)[]): string =>
    parts.filter(Boolean).join(' · ')
  const money = (v: string | number | null): string | null => (v ? formatMoney(Number(v)) : null)
  switch (label.kind) {
    case 'price':
      return { title: money(label.price) ?? '', detail: '' }
    case 'laptop': {
      const parts = [
        label.model,
        label.cpu,
        label.ram,
        label.storage,
        label.os,
        money(label.price)
      ].filter((v): v is string => !!v)
      return { title: parts[0] ?? '', detail: parts.slice(1).join(' · ') }
    }
    case 'hotspot':
      return {
        title: label.number ? formatPhone(label.number) : (label.network ?? 'Hotspot'),
        detail: label.number && label.network ? `Red: ${label.network}` : '',
        password: label.password ?? undefined
      }
    case 'id':
      return {
        title: label.code,
        detail: join([
          label.clientName,
          label.phone && formatPhone(label.phone),
          label.device,
          label.defect
        ])
      }
    case 'text':
      return { title: label.text.split('\n').join(' / '), detail: '' }
  }
}
