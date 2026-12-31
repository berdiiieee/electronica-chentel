import { useState, type FormEvent, type ReactElement, type ReactNode } from 'react'
import { InfoBar } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { MissingFields } from '@/components/common/MissingFields'
import { MoneyInput } from '@/components/common/MoneyInput'
import { RadioCards } from '@/components/common/RadioCards'
import { NumberInput } from '@/components/common/NumberInput'
import { TEXTAREA_CLASS } from '@/components/notes/styles'
import { SpecsSection } from './SpecsSection'
import { NO_SPECS, specsOf, type SpecsForm } from './specs'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { profit, returnableUnits, signedMoney, stockLine, todayInput } from '@/lib/products'
import { cn } from '@/lib/utils'
import type { Product } from '@/types'

const WIDE = 'sm:max-w-2xl'
/**
 * Nuevo y Editar pueden ser más altos que la ventana: se recorren por dentro, con los
 * botones siempre a la vista.
 */
const TALL = 'max-h-[calc(100dvh-2rem)] scroll-pb-28 overflow-y-auto'
// -bottom-6: el margen de abajo de la ventana (p-6) no cuenta para lo que se queda fijo
const TALL_FOOTER = 'sticky -bottom-6 z-10'

function Field({
  id,
  label,
  hint,
  children
}: Readonly<{ id?: string; label: string; hint?: string; children: ReactNode }>): ReactElement {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

function ErrorLine({ error }: Readonly<{ error: string }>): ReactElement | null {
  if (!error) return null
  return <InfoBar tone="error">{error}</InfoBar>
}

const money = (v: string): number | null => (v.trim() === '' ? null : Number(v))
const moneyText = (n: number | null | undefined): string =>
  n === null || n === undefined ? '' : String(n)
const errorText = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback

interface DialogProps {
  onClose: () => void
  /** saleId: la venta que se acaba de hacer, para poder deshacerla */
  onDone: (product: Product, message: string, saleId?: string) => void
}

/* ------------------------------------------------------------------ */
/* Nuevo producto y Editar                                             */
/* ------------------------------------------------------------------ */

interface EditForm extends SpecsForm {
  description: string
  detailsOnPurchase: string
  workDone: string
  purchasePrice: string
  expectedPrice: string
  minPrice: string
  partsCost: string
  notes: string
}

function formOf(p: Product): EditForm {
  return {
    description: p.description,
    detailsOnPurchase: p.detailsOnPurchase ?? '',
    workDone: p.workDone ?? '',
    purchasePrice: moneyText(p.purchasePrice),
    expectedPrice: moneyText(p.expectedPrice),
    minPrice: moneyText(p.minPrice),
    partsCost: p.partsCost ? String(p.partsCost) : '',
    notes: p.notes ?? '',
    ...specsOf(p)
  }
}

const MONEY_FIELDS = new Set<keyof EditForm>([
  'purchasePrice',
  'expectedPrice',
  'minPrice',
  'partsCost'
])

/** Solo lo que cambió (así corregir la descripción nunca toca cantidad ni estado). */
function changedFields(before: EditForm, after: EditForm): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(after) as (keyof EditForm)[]) {
    if (after[key].trim() === before[key].trim()) continue
    out[key] = MONEY_FIELDS.has(key) ? money(after[key]) : after[key].trim()
  }
  return out
}

export function EditProductDialog({
  product,
  onClose,
  onDone
}: Readonly<DialogProps & { product: Product }>): ReactElement {
  const [initial] = useState(() => formOf(product))
  const [form, setForm] = useState<EditForm>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (patch: Partial<EditForm>): void => setForm((f) => ({ ...f, ...patch }))
  const missing: string[] = []
  if (!form.description.trim()) missing.push('qué es')
  if (!form.purchasePrice.trim()) missing.push('cuánto te costó')
  const stock = stockLine(product)

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault()
    const changes = changedFields(initial, form)
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    setBusy(true)
    setError('')
    try {
      const updated = await api<Product>(`/products/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify(changes)
      })
      onDone(updated, 'Cambios guardados')
    } catch (err) {
      setError(errorText(err, 'No se pudo guardar'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={cn(WIDE, TALL)}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Editar producto</DialogTitle>
          <DialogDescription className="text-base">
            {stock ? `${stock}. ` : ''}La cantidad cambia con Vender, Mandar a partes o Regresar de
            partes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
          <Field id="p-desc" label="¿Qué es? *">
            <Input
              id="p-desc"
              autoFocus
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <Field id="p-details" label="Cómo venía al comprarlo">
            <Input
              id="p-details"
              value={form.detailsOnPurchase}
              onChange={(e) => set({ detailsOnPurchase: e.target.value })}
              placeholder="Ej. Sin disco, pantalla rota"
            />
          </Field>
          <Field id="p-work" label="Trabajo hecho">
            <Input
              id="p-work"
              value={form.workDone}
              onChange={(e) => set({ workDone: e.target.value })}
              placeholder="Ej. Disco nuevo y limpieza"
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field
              id="p-cost"
              label={product.originalQuantity > 1 ? 'Te costó cada uno *' : 'Te costó *'}
            >
              <MoneyInput
                id="p-cost"
                value={form.purchasePrice}
                onChange={(v) => set({ purchasePrice: v })}
              />
            </Field>
            <Field id="p-partscost" label="Gastado en refacciones">
              <MoneyInput
                id="p-partscost"
                value={form.partsCost}
                onChange={(v) => set({ partsCost: v })}
                placeholder="0"
              />
            </Field>
            <Field id="p-price" label="Precio de venta">
              <MoneyInput
                id="p-price"
                value={form.expectedPrice}
                onChange={(v) => set({ expectedPrice: v })}
              />
            </Field>
            <Field id="p-min" label="Lo menos que aceptas">
              <MoneyInput id="p-min" value={form.minPrice} onChange={(v) => set({ minPrice: v })} />
            </Field>
          </div>
          <SpecsSection form={form} onChange={set} />
          <Field id="p-notes" label="Notas">
            <textarea
              id="p-notes"
              className={TEXTAREA_CLASS}
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </Field>
          <ErrorLine error={error} />
          <MissingFields missing={missing} />
          <DialogFooter className={TALL_FOOTER}>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || missing.length > 0}>
              {busy ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function NewProductDialog({ onClose, onDone }: Readonly<DialogProps>): ReactElement {
  const [form, setForm] = useState({
    description: '',
    detailsOnPurchase: '',
    workDone: '',
    quantity: '1',
    cost: '',
    costMode: 'each' as 'each' | 'lot',
    expectedPrice: '',
    minPrice: '',
    ready: false,
    ...NO_SPECS
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof form>): void => setForm((f) => ({ ...f, ...patch }))
  const qty = Number(form.quantity)
  const qtyOk = Number.isInteger(qty) && qty >= 1 && qty <= 1000
  const lot = qtyOk && qty > 1 && form.costMode === 'lot'
  const missing: string[] = []
  if (!form.description.trim()) missing.push('qué es')
  if (!qtyOk) missing.push('cantidad (1 o más)')
  if (!form.cost.trim()) missing.push('cuánto te costó')

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const created = await api<Product>('/products', {
        method: 'POST',
        body: JSON.stringify({
          description: form.description,
          detailsOnPurchase: form.detailsOnPurchase,
          workDone: form.workDone,
          quantity: qty,
          [lot ? 'totalPrice' : 'purchasePrice']: money(form.cost),
          expectedPrice: money(form.expectedPrice),
          minPrice: money(form.minPrice),
          ...specsOf(form),
          status: form.ready ? 'for_sale' : 'in_progress'
        })
      })
      onDone(created, qty > 1 ? `Producto guardado (${qty} unidades)` : 'Producto guardado')
    } catch (err) {
      setError(errorText(err, 'No se pudo guardar'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={cn(WIDE, TALL)}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Nuevo producto</DialogTitle>
          <DialogDescription className="text-base">
            Un equipo que compraste para arreglar y vender.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
          <Field id="np-desc" label="¿Qué es? *">
            <Input
              id="np-desc"
              autoFocus
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
              placeholder="Ej. Laptop HP Pavilion i5, 8 GB"
            />
          </Field>
          <Field id="np-details" label="Cómo venía al comprarlo">
            <Input
              id="np-details"
              value={form.detailsOnPurchase}
              onChange={(e) => set({ detailsOnPurchase: e.target.value })}
              placeholder="Ej. Sin disco, pantalla rota"
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="np-qty" label="¿Cuántos compraste? *">
              <NumberInput
                id="np-qty"
                value={form.quantity}
                onChange={(quantity) => set({ quantity })}
              />
            </Field>
            <Field
              id="np-cost"
              label={
                lot
                  ? `¿Cuánto pagaste por los ${qty}? *`
                  : qty > 1
                    ? 'Te costó cada uno *'
                    : 'Te costó *'
              }
              hint={
                lot && form.cost
                  ? `Sale a ${formatMoney(Number(form.cost) / qty)} cada uno`
                  : undefined
              }
            >
              <MoneyInput id="np-cost" value={form.cost} onChange={(v) => set({ cost: v })} />
            </Field>
          </div>
          {qtyOk && qty > 1 && (
            <ChoiceChips
              label="El costo es"
              options={[
                { value: 'each', label: 'Lo que costó cada uno' },
                { value: 'lot', label: 'Lo que pagué por todos' }
              ]}
              value={form.costMode}
              onChange={(v) => set({ costMode: v as 'each' | 'lot' })}
            />
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field id="np-price" label="Precio de venta">
              <MoneyInput
                id="np-price"
                value={form.expectedPrice}
                onChange={(v) => set({ expectedPrice: v })}
              />
            </Field>
            <Field id="np-min" label="Lo menos que aceptas">
              <MoneyInput
                id="np-min"
                value={form.minPrice}
                onChange={(v) => set({ minPrice: v })}
              />
            </Field>
          </div>
          <Field id="np-work" label="Trabajo hecho">
            <Input
              id="np-work"
              value={form.workDone}
              onChange={(e) => set({ workDone: e.target.value })}
              placeholder="Ej. Disco nuevo y limpieza"
            />
          </Field>
          <SpecsSection form={form} onChange={set} />
          <label className="flex cursor-pointer items-center gap-3 text-base">
            <Checkbox
              checked={form.ready}
              onCheckedChange={(v) => set({ ready: v === true })}
              className="size-6"
            />
            Ya está listo para vender
          </label>
          <ErrorLine error={error} />
          <MissingFields missing={missing} />
          <DialogFooter className={TALL_FOOTER}>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || missing.length > 0}>
              {busy ? 'Guardando…' : 'Guardar producto'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/* Vender                                                              */
/* ------------------------------------------------------------------ */

export function SellDialog({
  product,
  onClose,
  onDone
}: Readonly<DialogProps & { product: Product }>): ReactElement {
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState(moneyText(product.expectedPrice))
  const [date, setDate] = useState(() => todayInput())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [today] = useState(() => todayInput())

  const qty = Number(quantity)
  const qtyOk = Number.isInteger(qty) && qty >= 1 && qty <= product.quantity
  const unitPrice = Number(price)
  const priceOk = price.trim() !== '' && Number.isFinite(unitPrice) && unitPrice >= 0
  const belowMin = priceOk && product.minPrice !== null && unitPrice < product.minPrice
  const missing: string[] = []
  if (!qtyOk) missing.push(`cantidad (1 a ${product.quantity})`)
  if (!priceOk) missing.push('en cuánto lo vendiste')
  if (!date) missing.push('fecha')
  const gain = qtyOk && priceOk ? profit(product, { quantity: qty, unitPrice }) : null

  async function sell(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const updated = await api<Product>(`/products/${product.id}/sell`, {
        method: 'POST',
        body: JSON.stringify({ quantity: qty, unitPrice, soldAt: date })
      })
      const before = new Set((product.sales ?? []).map((x) => x.id))
      const sale = updated.sales?.find((x) => !before.has(x.id))
      onDone(updated, `Vendido: ${formatMoney(qty * unitPrice)}`, sale?.id)
    } catch (err) {
      setError(errorText(err, 'No se pudo guardar la venta'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Vender</DialogTitle>
          <DialogDescription className="text-base">
            {product.description}
            {product.quantity > 1 ? ` · quedan ${product.quantity}` : ''}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void sell(e)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <Field
              id="sell-price"
              label={
                product.quantity > 1
                  ? '¿En cuánto vendiste cada uno? *'
                  : '¿En cuánto lo vendiste? *'
              }
            >
              <MoneyInput id="sell-price" value={price} onChange={setPrice} autoFocus />
            </Field>
            {product.quantity > 1 && (
              <Field id="sell-qty" label="¿Cuántos? *">
                <NumberInput id="sell-qty" value={quantity} onChange={setQuantity} />
              </Field>
            )}
            <Field id="sell-date" label="Fecha de la venta">
              <Input
                id="sell-date"
                type="date"
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          </div>
          {belowMin && (
            <InfoBar tone="warning">
              Está abajo de lo menos que aceptabas ({formatMoney(product.minPrice)}).
            </InfoBar>
          )}
          {gain !== null && (
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-muted/50 px-5 py-4 text-lg">
              <div>
                <p className="text-sm text-muted-foreground">Cobras</p>
                <p className="font-bold">{formatMoney(qty * unitPrice)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {product.originalQuantity > 1 ? 'Ganancia del lote hasta hoy' : 'Ganancia'}
                </p>
                <p className={cn('font-bold', gain < 0 ? 'text-red-700' : 'text-emerald-700')}>
                  {signedMoney(gain)}
                </p>
              </div>
            </div>
          )}
          <ErrorLine error={error} />
          <MissingFields missing={missing} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || missing.length > 0}>
              {busy ? 'Guardando…' : 'Guardar venta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/* Regresar una venta                                                  */
/* ------------------------------------------------------------------ */

/** Se anotó mal o el cliente lo devolvió: vuelve a la existencia y esa venta deja de contar. */
export function UndoSaleDialog({
  product,
  onClose,
  onDone
}: Readonly<DialogProps & { product: Product }>): ReactElement {
  // La más reciente primero: casi siempre es esa
  const sales = [...(product.sales ?? [])].reverse()
  const [saleId, setSaleId] = useState(sales[0].id)
  const sale = sales.find((x) => x.id === saleId) ?? sales[0]
  const [units, setUnits] = useState(String(sale.quantity))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = unitsOk(units, sale.quantity)
  const back = ok ? Number(units) : 0

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const updated = await api<Product>(`/products/${product.id}/sales/${sale.id}/undo`, {
        method: 'POST',
        body: JSON.stringify({ quantity: back })
      })
      onDone(updated, back === 1 ? 'Regresó a la venta' : `Regresaron ${back} a la venta`)
    } catch (err) {
      setError(errorText(err, 'No se pudo regresar'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Regresar a la venta</DialogTitle>
          <DialogDescription className="text-base">
            {product.description}
            {sales.length === 1 &&
              ` · se vendió el ${formatDate(sale.soldAt)} en ${formatMoney(sale.unitPrice)}`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
          {sales.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <Label>¿Cuál venta?</Label>
              <RadioCards
                label="Cuál venta"
                value={sale.id}
                onChange={(id) => {
                  setSaleId(id)
                  setUnits(String(sales.find((x) => x.id === id)?.quantity ?? 1))
                }}
                options={sales.map((x) => ({
                  value: x.id,
                  label: `${formatDate(x.soldAt)} · ${x.quantity} a ${formatMoney(x.unitPrice)}`
                }))}
              />
            </div>
          )}
          <UnitsField
            id="undo-units"
            label="¿Cuántos regresan? *"
            max={sale.quantity}
            value={units}
            onChange={setUnits}
          />
          <p className="text-base text-muted-foreground">
            Si se anotó mal o lo devolvieron.{' '}
            {ok && `Se restan ${formatMoney(back * sale.unitPrice)} de lo vendido ese día.`}
          </p>
          <ErrorLine error={error} />
          <MissingFields missing={ok ? [] : [`cuántos (1 a ${sale.quantity})`]} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || !ok}>
              {busy ? 'Guardando…' : 'Regresar a la venta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/* Mandar a partes / Regresar de partes                                */
/* ------------------------------------------------------------------ */

function UnitsField({
  id,
  label,
  max,
  value,
  onChange
}: Readonly<{
  id: string
  label: string
  max: number
  value: string
  onChange: (v: string) => void
}>): ReactElement | null {
  if (max <= 1) return null
  return (
    <Field id={id} label={label} hint={`De 1 a ${max}`}>
      <NumberInput id={id} className="w-40" value={value} onChange={onChange} />
    </Field>
  )
}

const unitsOk = (v: string, max: number): boolean => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= max
}

export function ToPartsDialog({
  product,
  onClose,
  onDone
}: Readonly<DialogProps & { product: Product }>): ReactElement {
  const [units, setUnits] = useState('1')
  const [reason, setReason] = useState('')
  const [taken, setTaken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = unitsOk(units, product.quantity)

  async function send(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await api<{ product: Product }>(`/products/${product.id}/to-parts`, {
        method: 'POST',
        body: JSON.stringify({ units: Number(units), reason, takenNote: taken })
      })
      onDone(r.product, Number(units) > 1 ? `${units} unidades a partes` : 'Mandado a partes')
    } catch (err) {
      setError(errorText(err, 'No se pudo mandar a partes'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Mandar a partes</DialogTitle>
          <DialogDescription className="text-base">
            {product.description}. Aparecerá en Partes para usarlo en otras reparaciones.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-4">
          <UnitsField
            id="tp-units"
            label="¿Cuántas unidades?"
            max={product.quantity}
            value={units}
            onChange={setUnits}
          />
          <Field id="tp-reason" label="¿Por qué? ¿Qué falla o qué le falta?">
            <Input
              id="tp-reason"
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. No prende, tarjeta madre dañada"
            />
          </Field>
          <Field id="tp-taken" label="¿Le quitaste algo para otro equipo?">
            <Input
              id="tp-taken"
              value={taken}
              onChange={(e) => setTaken(e.target.value)}
              placeholder="Ej. La pantalla"
            />
          </Field>
          <ErrorLine error={error} />
          <MissingFields missing={ok ? [] : [`cantidad (1 a ${product.quantity})`]} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || !ok}>
              {busy ? 'Guardando…' : 'Mandar a partes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function FromPartsDialog({
  product,
  onClose,
  onDone
}: Readonly<DialogProps & { product: Product }>): ReactElement {
  const max = returnableUnits(product)
  const [units, setUnits] = useState('1')
  const [workDone, setWorkDone] = useState(product.workDone ?? '')
  const [extraCost, setExtraCost] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = unitsOk(units, max)

  async function send(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const updated = await api<Product>(`/products/${product.id}/from-parts`, {
        method: 'POST',
        body: JSON.stringify({
          units: Number(units),
          workDone: workDone.trim() === (product.workDone ?? '').trim() ? undefined : workDone,
          extraPartsCost: money(extraCost)
        })
      })
      onDone(updated, 'Regresó de partes: ya está en venta')
    } catch (err) {
      setError(errorText(err, 'No se pudo regresar de partes'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Regresar de partes</DialogTitle>
          <DialogDescription className="text-base">
            {product.description}. Lo arreglaste: sale de Partes y queda en venta.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-4">
          <UnitsField
            id="fp-units"
            label="¿Cuántas unidades arreglaste?"
            max={max}
            value={units}
            onChange={setUnits}
          />
          <Field id="fp-work" label="¿Qué le hiciste?">
            <Input
              id="fp-work"
              autoFocus
              value={workDone}
              onChange={(e) => setWorkDone(e.target.value)}
              placeholder="Ej. Cambié la tarjeta madre"
            />
          </Field>
          <Field
            id="fp-cost"
            label="¿Gastaste en refacciones para arreglarlo?"
            hint={
              product.partsCost > 0
                ? `Se suma a los ${formatMoney(product.partsCost)} que ya llevabas`
                : undefined
            }
          >
            <MoneyInput id="fp-cost" value={extraCost} onChange={setExtraCost} placeholder="0" />
          </Field>
          <ErrorLine error={error} />
          <MissingFields missing={ok ? [] : [`cantidad (1 a ${max})`]} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || !ok}>
              {busy ? 'Guardando…' : 'Regresar a la venta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
