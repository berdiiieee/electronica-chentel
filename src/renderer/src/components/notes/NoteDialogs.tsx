import { useState, type ReactElement } from 'react'
import { Archive, MessageCircle } from 'lucide-react'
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
import { RadioCards } from '@/components/common/RadioCards'
import { PrintLabels } from '@/components/notes/PrintLabels'
import { ListAutocomplete } from '@/components/common/ListAutocomplete'
import { useDeviceLists } from './device-lists'
import { MissingFields } from '@/components/common/MissingFields'
import { MoneyInput } from '@/components/common/MoneyInput'
import { NumberInput } from '@/components/common/NumberInput'
import { cleanList, formatDate, formatMoney, formatPhone, joinEs } from '@/lib/format'
import { contactPhone } from '@/lib/messages'
import { cn } from '@/lib/utils'
import { codeOf, daysLabel, daysSince, deviceLabel, isItemClosed } from '@/lib/notes'
import type { NoteItem, ServiceNote, Technician } from '@/types'
import { TEXTAREA_CLASS } from './styles'

const WIDE = 'sm:max-w-2xl'

function WhatsAppCheck({
  checked,
  onChange,
  label,
  phone
}: Readonly<{
  checked: boolean
  onChange: (v: boolean) => void
  /** Lo que se le dice: "que ya está listo" */
  label: string
  phone: string | null
}>): ReactElement {
  if (!phone)
    return (
      <p className="text-base text-muted-foreground">
        El cliente no tiene teléfono: no se manda WhatsApp.
      </p>
    )
  return (
    <label className="flex cursor-pointer items-center gap-3 text-base font-semibold">
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        className="size-6"
      />
      <MessageCircle className="size-5 shrink-0 text-success" aria-hidden />
      <span>
        Avisar por WhatsApp al{' '}
        <span className="font-mono whitespace-nowrap">{formatPhone(phone)}</span> {label}
      </span>
    </label>
  )
}

/* ------------------------------------------------------------------ */
/*  Marcar como listo                                                  */
/* ------------------------------------------------------------------ */

export interface ReadyInput {
  workNotes: string
  finalCost: string
  repairedById: string | null
  sendWhatsApp: boolean
}

export function ReadyDialog({
  note,
  item,
  technicians,
  defaultTechnician,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  item: NoteItem
  technicians: Technician[]
  defaultTechnician: string | null
  onCancel: () => void
  onConfirm: (input: ReadyInput) => Promise<void>
}>): ReactElement {
  const phone = contactPhone(note)
  const [form, setForm] = useState<ReadyInput>({
    workNotes: '',
    finalCost: item.finalCost?.toString() ?? '',
    repairedById: item.repairedById ?? defaultTechnician,
    sendWhatsApp: !!phone
  })
  const [busy, setBusy] = useState(false)
  const missing: string[] = []
  // El mensaje solo dice el precio que se escriba aquí; la revisión no es el costo
  const noCost = form.sendWhatsApp && !item.rework && form.finalCost.trim() === ''
  if (technicians.length > 0 && !form.repairedById) missing.push('quién lo reparó')

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Marcar como listo: {codeOf(note, item)}</DialogTitle>
          <DialogDescription className="text-base">
            {deviceLabel(item)} · Falla: {item.defect}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ready-work">¿Qué se le hizo?</Label>
            <textarea
              id="ready-work"
              autoFocus
              className={TEXTAREA_CLASS}
              value={form.workNotes}
              onChange={(e) => setForm({ ...form, workNotes: e.target.value })}
              placeholder="Ej. Cambio de batería y limpieza del puerto de carga"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ready-cost">Costo final</Label>
              <MoneyInput
                id="ready-cost"
                value={form.finalCost}
                onChange={(v) => setForm({ ...form, finalCost: v })}
              />
              {item.rework ? (
                <p className="text-base text-muted-foreground">
                  Es garantía: si no se cobra, déjalo vacío.
                </p>
              ) : (
                !!item.estimatedCost && (
                  <p className="text-base text-muted-foreground">
                    Revisión: {formatMoney(Number(item.estimatedCost))}
                  </p>
                )
              )}
            </div>
          </div>
          {technicians.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label>¿Quién lo reparó? *</Label>
              <ChoiceChips
                label="Técnico que reparó"
                options={technicians.map((t) => ({ value: t.id, label: t.name }))}
                value={form.repairedById}
                onChange={(v) => setForm({ ...form, repairedById: v })}
              />
            </div>
          )}
          <WhatsAppCheck
            checked={form.sendWhatsApp}
            onChange={(v) => setForm({ ...form, sendWhatsApp: v })}
            label="que ya está listo"
            phone={phone}
          />
          {noCost && (
            <InfoBar tone="warning" live={false}>
              Falta el costo final: el mensaje no dirá cuánto es.
            </InfoBar>
          )}
        </div>
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={missing} />
          <div className="flex gap-3 sm:ml-auto">
            <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
              Cancelar
            </Button>
            <Button
              size="lg"
              disabled={busy || missing.length > 0}
              onClick={async () => {
                setBusy(true)
                try {
                  await onConfirm(form)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Guardando…' : 'Marcar como listo'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  No tiene arreglo                                                   */
/* ------------------------------------------------------------------ */

/** El anticipo que todavía no se descuenta ni se regresa */
const depositOf = (note: ServiceNote): number =>
  note.deposit && !note.depositUsedAt ? Number(note.deposit) : 0

/**
 * Se le regresa sin reparar: porque no tuvo arreglo o porque el cliente no quiso (`declined`). Se
 * anota la revisión en cuanto se sabe; al devolverlo ya viene puesta. Es opcional: a veces no se
 * cobra.
 */
export function UnrepairableDialog({
  note,
  item,
  declined = false,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  item: NoteItem
  declined?: boolean
  onCancel: () => void
  /** Lo que se cobra por revisarlo ('' = nada) y si se le avisa */
  onConfirm: (reviewCost: string, sendWhatsApp: boolean) => Promise<void>
}>): ReactElement {
  const phone = contactPhone(note)
  const [sendWhatsApp, setSendWhatsApp] = useState(!!phone)
  const [cost, setCost] = useState(item.estimatedCost?.toString() ?? '')
  const [busy, setBusy] = useState(false)
  const amount = cost.trim() === '' ? 0 : Number(cost)
  const valid = Number.isFinite(amount) && amount >= 0
  const code = codeOf(note, item)
  // Solo si es lo único que falta: con otros aparatos, el anticipo se descuenta de esos
  const alone = note.items.every((i) => i.id === item.id || isItemClosed(i))
  const leftover = valid && alone ? Math.max(0, depositOf(note) - amount) : 0

  async function submit(): Promise<void> {
    if (!valid || busy) return
    setBusy(true)
    try {
      await onConfirm(cost, sendWhatsApp)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-2xl">
            {declined ? `${code}: no quiso reparar` : `¿${code} no tiene arreglo?`}
          </DialogTitle>
          <DialogDescription className="text-base">
            {deviceLabel(item) || 'Aparato'} · Falla: {item.defect}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <Label htmlFor="unrepairable-cost">¿Cuánto se cobra de revisión? (opcional)</Label>
          <MoneyInput
            id="unrepairable-cost"
            value={cost}
            onChange={setCost}
            placeholder="0"
            autoFocus
          />
          <p className="text-base text-muted-foreground">
            {item.finalCost !== null
              ? `Tenía un costo final de ${formatMoney(item.finalCost)}: se quita y solo se cobra la revisión.`
              : 'Si no se cobra, déjalo vacío.'}
          </p>
        </form>
        <p className="text-base text-muted-foreground">
          Queda esperando a que pase por él. No lleva garantía.
        </p>
        {leftover > 0 && (
          <InfoBar tone="warning" live={false}>
            Dejó {formatMoney(depositOf(note))} de anticipo. Cuando venga le sobran{' '}
            {formatMoney(leftover)}: regrésaselos.
          </InfoBar>
        )}
        <WhatsAppCheck
          checked={sendWhatsApp}
          onChange={setSendWhatsApp}
          label={declined ? 'que pase por él, sin reparar' : 'que no tuvo arreglo'}
          phone={phone}
        />
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={valid ? [] : ['un precio válido']} />
          <div className="flex gap-3 sm:ml-auto">
            <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
              Cancelar
            </Button>
            <Button size="lg" disabled={busy || !valid} onClick={() => void submit()}>
              {busy ? 'Guardando…' : declined ? 'No quiso reparar' : 'Sí, no tiene arreglo'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Entregar uno o varios                                              */
/* ------------------------------------------------------------------ */

export interface DeliverInput {
  itemIds: string[]
  warrantyDays: string
  /** Lo que se cobró de cada aparato ('' = sin precio) */
  finalCosts: Record<string, string>
  sendWhatsApp: boolean
}

/** Lo que ya trae: el costo final o, si no tuvo arreglo, la revisión. */
function startingPrice(item: NoteItem): string {
  if (item.finalCost !== null) return String(item.finalCost)
  if (item.status === 'unrepairable' && item.estimatedCost !== null)
    return String(item.estimatedCost)
  return ''
}

/** Lo reparado debe llevar precio; lo que no tuvo arreglo o es garantía, no siempre. */
function needsPrice(item: NoteItem): boolean {
  return item.status !== 'unrepairable' && !item.rework
}

function priceLabel(item: NoteItem): string {
  if (item.status === 'unrepairable') return 'Revisión'
  return item.rework ? 'Garantía' : 'Precio'
}

function statusLabel(item: NoteItem): string {
  if (item.status === 'pending') return 'En taller'
  if (item.status === 'unrepairable') return item.declined ? 'No quiso' : 'Sin arreglo'
  return 'Listo'
}

export function DeliverDialog({
  note,
  preselect,
  warrantyDays,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  preselect: string[]
  warrantyDays: number
  onCancel: () => void
  onConfirm: (input: DeliverInput) => Promise<void>
}>): ReactElement {
  const phone = contactPhone(note)
  const candidates = note.items.filter((i) => !isItemClosed(i))
  const [selected, setSelected] = useState<string[]>(preselect)
  const [days, setDays] = useState(String(warrantyDays))
  const [sendWhatsApp, setSendWhatsApp] = useState(!!phone)
  // Se cobra lo que se escriba aquí: ya viene el costo final (o la revisión si no tuvo arreglo)
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(candidates.map((c) => [c.id, startingPrice(c)]))
  )
  /** Dio "Entregar" con algo sin precio: se pregunta antes de seguir */
  const [askNoPrice, setAskNoPrice] = useState(false)
  const [busy, setBusy] = useState(false)

  const chosen = candidates.filter((c) => selected.includes(c.id))
  const repaired = chosen.filter((c) => c.status !== 'unrepairable')
  const stillInShop = chosen.filter((c) => c.status === 'pending')
  const replaced = repaired.find((c) => c.rework && c.warrantyNow)?.warrantyNow?.endDate
  const [now] = useState(() => new Date())
  const priceOf = (c: NoteItem): number | null => {
    const v = (prices[c.id] ?? '').trim()
    return v === '' || !Number.isFinite(Number(v)) ? null : Number(v)
  }
  const noPrice = chosen.filter((c) => needsPrice(c) && priceOf(c) === null)
  const invalid = chosen.filter((c) => {
    const v = (prices[c.id] ?? '').trim()
    return v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)
  })
  const total = chosen.reduce((sum, c) => sum + (priceOf(c) ?? 0), 0)
  // El anticipo se descuenta una sola vez, en la primera entrega
  const deposit = depositOf(note)
  const toCharge = Math.max(0, total - deposit)
  const leftover = deposit > total ? deposit - total : 0
  const confirming = askNoPrice && noPrice.length > 0
  const noPriceCodes = joinEs(noPrice.map((c) => codeOf(note, c)))

  function toggle(id: string, on: boolean): void {
    setSelected((s) => (on ? [...s, id] : s.filter((x) => x !== id)))
  }

  function focusPrice(id: string): void {
    setTimeout(() => document.getElementById(`deliver-price-${id}`)?.focus(), 0)
  }

  async function submit(): Promise<void> {
    if (noPrice.length > 0 && !confirming) {
      setAskNoPrice(true)
      return
    }
    setBusy(true)
    try {
      await onConfirm({
        itemIds: chosen.map((c) => c.id),
        warrantyDays: days,
        finalCosts: Object.fromEntries(chosen.map((c) => [c.id, prices[c.id] ?? ''])),
        sendWhatsApp
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent
        className={WIDE}
        // El cursor empieza en el primer precio que falte (o en el primero), no en "Se lleva todo"
        onOpenAutoFocus={(e) => {
          const first = noPrice[0] ?? chosen[0]
          const input = first && document.getElementById(`deliver-price-${first.id}`)
          if (!(input instanceof HTMLInputElement)) return
          e.preventDefault()
          input.focus()
          input.select()
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-2xl">Entregar al cliente</DialogTitle>
          <DialogDescription className="text-base">
            {note.clientName ?? note.client?.name} · {note.ticketNumber}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {candidates.length > 1 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-base font-semibold">¿Qué se lleva?</p>
              {selected.length < candidates.length && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelected(candidates.map((c) => c.id))}
                >
                  Se lleva todo
                </Button>
              )}
            </div>
          )}
          <ul className="flex flex-col gap-2">
            {candidates.map((c) => {
              const isChosen = selected.includes(c.id)
              const missing = isChosen && needsPrice(c) && priceOf(c) === null
              return (
                <li
                  key={c.id}
                  className={cn(
                    'flex items-center gap-4 rounded-xl border px-4 py-3 text-base',
                    isChosen ? 'border-foreground' : 'border-border'
                  )}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <Checkbox
                      checked={isChosen}
                      onCheckedChange={(v) => toggle(c.id, v === true)}
                      className="size-6"
                    />
                    <span className="font-mono font-bold">{codeOf(note, c)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{deviceLabel(c)}</span>
                      <span className="block text-sm text-muted-foreground">
                        {statusLabel(c)}
                        {c.accessories ? ` · Dejó: ${c.accessories}` : ''}
                      </span>
                    </span>
                  </label>
                  {isChosen ? (
                    <div className="flex w-36 shrink-0 flex-col gap-1">
                      <Label htmlFor={`deliver-price-${c.id}`} className="text-sm">
                        {priceLabel(c)}
                      </Label>
                      <div
                        className={cn(
                          'rounded-lg',
                          missing && 'ring-2 ring-amber-400 ring-offset-1'
                        )}
                      >
                        <MoneyInput
                          id={`deliver-price-${c.id}`}
                          value={prices[c.id] ?? ''}
                          onChange={(v) => setPrices((p) => ({ ...p, [c.id]: v }))}
                          placeholder={needsPrice(c) ? '' : '0'}
                        />
                      </div>
                    </div>
                  ) : (
                    <span className="w-36 shrink-0 text-right text-muted-foreground">
                      {priceOf(c) !== null ? formatMoney(priceOf(c) ?? 0) : ''}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          {stillInShop.length > 0 && (
            <InfoBar>
              {stillInShop.map((c) => codeOf(note, c)).join(', ')} no se ha marcado como listo; se
              entregará como reparado.
            </InfoBar>
          )}
          {noPrice.length > 0 && !confirming && (
            <InfoBar tone="warning">
              {noPrice.length === 1
                ? `Falta el precio de ${noPriceCodes}: ponle lo que se cobró.`
                : `Falta el precio de ${noPriceCodes}: ponles lo que se cobró.`}
            </InfoBar>
          )}
          {repaired.length > 0 && (
            <div className="flex items-center gap-3">
              <Label htmlFor="deliver-days">Días de garantía</Label>
              <NumberInput id="deliver-days" className="w-28" value={days} onChange={setDays} />
              {replaced && (
                <p className="text-base text-muted-foreground">
                  Esta garantía reemplaza a la de antes (
                  {new Date(replaced) < now ? 'venció' : 'vencía'} el {formatDate(replaced)}).
                </p>
              )}
            </div>
          )}
          {chosen.length > 0 && (
            <div className="rounded-lg border border-border bg-secondary px-4 py-3">
              {deposit > 0 && (
                <p className="text-base text-muted-foreground">
                  Total {formatMoney(total)} − anticipo {formatMoney(deposit)}
                  {note.depositAt ? ` (dejó el ${formatDate(note.depositAt)})` : ''}
                </p>
              )}
              <p className="text-xl">
                A cobrar: <strong className="text-2xl">{formatMoney(toCharge)}</strong>
                {noPrice.length > 0 && (
                  <span className="text-base text-muted-foreground">
                    {' '}
                    (sin contar {noPriceCodes})
                  </span>
                )}
              </p>
              {leftover > 0 && (
                <p className="mt-1 text-base font-semibold text-foreground">
                  El anticipo alcanza y sobran {formatMoney(leftover)}: regrésaselos.
                </p>
              )}
            </div>
          )}
          <WhatsAppCheck
            checked={sendWhatsApp}
            onChange={setSendWhatsApp}
            label="que se entregó"
            phone={phone}
          />
        </div>
        {confirming ? (
          <DialogFooter className="gap-3 sm:flex-col">
            <InfoBar tone="warning" title="¿Entregar sin precio?">
              {noPriceCodes} {noPrice.length === 1 ? 'no tiene' : 'no tienen'} precio y no contará
              en lo cobrado ni en Estadísticas.
            </InfoBar>
            <div className="flex justify-end gap-3">
              <Button
                size="lg"
                autoFocus
                onClick={() => {
                  setAskNoPrice(false)
                  focusPrice(noPrice[0].id)
                }}
                disabled={busy}
              >
                Ponerle precio
              </Button>
              <Button variant="outline" size="lg" onClick={() => void submit()} disabled={busy}>
                {busy ? 'Entregando…' : 'Entregar sin precio'}
              </Button>
            </div>
          </DialogFooter>
        ) : (
          <DialogFooter className="items-center gap-3 sm:justify-between">
            <MissingFields
              missing={
                invalid.length > 0
                  ? [`un precio válido en ${joinEs(invalid.map((c) => codeOf(note, c)))}`]
                  : chosen.length === 0
                    ? ['marcar qué se lleva']
                    : []
              }
            />
            <div className="flex gap-3 sm:ml-auto">
              <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
                Cancelar
              </Button>
              <Button
                size="lg"
                disabled={busy || chosen.length === 0 || invalid.length > 0}
                onClick={() => void submit()}
              >
                {busy
                  ? 'Entregando…'
                  : chosen.length > 1
                    ? `Entregar ${chosen.length} aparatos`
                    : 'Entregar'}
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  No lo recogieron: se queda en el taller                            */
/* ------------------------------------------------------------------ */

export interface KeepInput {
  reason: string | null
  toProducts: boolean
}

const KEEP_REASONS = ['No vino por él', 'No contesta', 'Dijo que lo dejaba']

/**
 * Un solo paso para lo que no recogen: sale de los pendientes y, casi siempre,
 * entra a Mis productos "A partes". Si sirve, desde ahí se pasa a la venta.
 */
export function KeepDialog({
  note,
  item,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  item: NoteItem
  onCancel: () => void
  onConfirm: (input: KeepInput) => Promise<void>
}>): ReactElement {
  const [reason, setReason] = useState<string | null>(null)
  const [toProducts, setToProducts] = useState(true)
  const [busy, setBusy] = useState(false)
  const since = item.readyAt ?? item.notifiedAt ?? null
  const days = daysSince(since ?? note.date)
  let stay: string
  if (since)
    stay = days === 0 ? 'Quedó listo hoy' : `Esperando desde hace ${daysLabel(days).toLowerCase()}`
  else stay = days === 0 ? 'Llegó hoy' : `Lleva ${daysLabel(days).toLowerCase()} en el taller`
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">
            ¿{codeOf(note, item)} se quedó en el taller?
          </DialogTitle>
          <DialogDescription className="text-base">
            {deviceLabel(item) || 'Aparato'} · {stay}
            {item.reminderCount
              ? ` · ${item.reminderCount === 1 ? '1 recordatorio' : `${item.reminderCount} recordatorios`}`
              : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>¿Por qué? (opcional)</Label>
            <ChoiceChips
              label="Por qué se quedó"
              options={KEEP_REASONS.map((r) => ({ value: r, label: r }))}
              value={reason}
              onChange={(v) => setReason((r) => (r === v ? null : v))}
            />
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border px-4 py-3 text-base has-[:checked]:border-foreground">
            <Checkbox
              checked={toProducts}
              onCheckedChange={(v) => setToProducts(v === true)}
              className="mt-0.5 size-6"
            />
            <span>
              <span className="font-semibold">Pasarlo a Mis productos, en “A partes”</span>
              <span className="block text-muted-foreground">
                Para sacarle piezas. Si sí sirve, desde ahí se regresa a la venta.
              </span>
            </span>
          </label>
          <p className="text-base text-muted-foreground">
            Ya no cuenta como pendiente. Si el cliente regresa, usa “Regresar al taller”.
          </p>
        </div>
        <DialogFooter className="gap-3">
          <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button
            size="lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm({ reason, toProducts })
              } finally {
                setBusy(false)
              }
            }}
          >
            <Archive aria-hidden />
            {busy ? 'Guardando…' : 'Se quedó en el taller'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Anticipo                                                           */
/* ------------------------------------------------------------------ */

export function DepositDialog({
  note,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  onCancel: () => void
  /** null = quitar el anticipo */
  onConfirm: (amount: number | null) => Promise<void>
}>): ReactElement {
  // Si ya se le regresó, este sería otro anticipo
  const current = note.deposit != null && !note.depositReturned ? Number(note.deposit) : null
  const [value, setValue] = useState(current ? String(current) : '')
  const [busy, setBusy] = useState(false)
  const amount = value.trim() === '' ? null : Number(value)
  const valid = amount === null || (Number.isFinite(amount) && amount >= 0)

  async function submit(next: number | null): Promise<void> {
    setBusy(true)
    try {
      await onConfirm(next)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-2xl">Anticipo de {note.ticketNumber}</DialogTitle>
          <DialogDescription className="text-base">
            Lo que el cliente dejó a cuenta. Se descuenta al entregar.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !busy) void submit(amount || null)
          }}
        >
          <Label htmlFor="deposit-amount">¿Cuánto dejó?</Label>
          <MoneyInput
            id="deposit-amount"
            value={value}
            onChange={setValue}
            placeholder="0"
            autoFocus
          />
        </form>
        <DialogFooter className="gap-3 sm:justify-between">
          {current ? (
            <Button variant="outline" size="lg" disabled={busy} onClick={() => void submit(null)}>
              Quitar anticipo
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-3">
            <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
              Cancelar
            </Button>
            <Button size="lg" disabled={busy || !valid} onClick={() => void submit(amount || null)}>
              {busy ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Cancelar: solo lo que se anotó por error                           */
/* ------------------------------------------------------------------ */

export function CancelItemDialog({
  note,
  item,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  item: NoteItem
  onCancel: () => void
  onConfirm: (depositReturned: boolean) => Promise<void>
}>): ReactElement {
  // Con otros aparatos por entregar, el anticipo se descuenta de esos
  const alone = note.items.every((i) => i.id === item.id || isItemClosed(i))
  const deposit = alone ? depositOf(note) : 0
  const [returned, setReturned] = useState<'yes' | 'no' | null>(null)
  const [busy, setBusy] = useState(false)
  const missing = deposit > 0 && !returned ? ['si ya se le regresó el anticipo'] : []
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">¿{codeOf(note, item)} se anotó por error?</DialogTitle>
          <DialogDescription className="text-base">
            Queda cancelado: no cuenta como pendiente ni se le avisa al cliente.
          </DialogDescription>
        </DialogHeader>
        {item.status === 'pending' && (
          <InfoBar live={false}>
            Si el cliente ya no quiso la reparación, usa “El cliente no quiso”: se cobra la revisión
            y se le avisa que pase por él.
          </InfoBar>
        )}
        {deposit > 0 && (
          <div className="flex flex-col gap-1.5">
            <Label>¿Ya se le regresó el anticipo de {formatMoney(deposit)}? *</Label>
            <RadioCards
              columns={2}
              label="Si ya se le regresó el anticipo"
              options={[
                { value: 'yes', label: 'Sí, ya se le regresó' },
                { value: 'no', label: 'Todavía no' }
              ]}
              value={returned}
              onChange={setReturned}
            />
            {returned === 'no' && (
              <p className="text-base text-muted-foreground">
                Cuando se lo regreses, anótalo en el “Más” de la nota.
              </p>
            )}
          </div>
        )}
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={missing} />
          <div className="flex gap-3 sm:ml-auto">
            <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
              No cancelar
            </Button>
            <Button
              variant="destructive"
              size="lg"
              disabled={busy || missing.length > 0}
              onClick={async () => {
                setBusy(true)
                try {
                  await onConfirm(returned === 'yes')
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Guardando…' : 'Sí, fue un error'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Garantía                                                           */
/* ------------------------------------------------------------------ */

export interface WarrantyInput {
  defect: string
  accessories: string
  notes: string
  receivedById: string | null
  sendWhatsApp: boolean
}

/** Lo mismo que se pregunta en una nota nueva, sin volver a escribir el cliente ni el aparato. */
export function WarrantyDialog({
  note,
  item,
  technicians,
  defaultTechnician,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  item: NoteItem
  technicians: Technician[]
  /** El último que recibió en esta PC */
  defaultTechnician: string | null
  onCancel: () => void
  onConfirm: (input: WarrantyInput) => Promise<void>
}>): ReactElement {
  const phone = contactPhone(note)
  const lists = useDeviceLists(item.deviceType ?? '')
  const [form, setForm] = useState<WarrantyInput>({
    defect: '',
    accessories: '',
    notes: '',
    receivedById: technicians.some((t) => t.id === defaultTechnician) ? defaultTechnician : null,
    sendWhatsApp: !!phone
  })
  const [busy, setBusy] = useState(false)
  const missing: string[] = []
  if (!form.defect.trim()) missing.push('qué falla tiene ahora')
  if (technicians.length > 0 && !form.receivedById) missing.push('quién recibió')
  const common = lists.accessories.slice(0, 3)
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Entrada por garantía</DialogTitle>
          <DialogDescription className="text-base">
            Se hace una nota nueva a nombre de {note.clientName ?? note.client?.name} para{' '}
            {deviceLabel(item)} ({codeOf(note, item)}), sin costo de revisión.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="warranty-defect">¿Qué falla tiene ahora? *</Label>
            <Input
              id="warranty-defect"
              autoFocus
              value={form.defect}
              onChange={(e) => setForm({ ...form, defect: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="warranty-accessories">¿Dejó algo más con el aparato? (opcional)</Label>
            <ListAutocomplete
              id="warranty-accessories"
              value={form.accessories}
              onChange={(v) => setForm((f) => ({ ...f, accessories: v }))}
              suggestions={lists.accessories}
              edit={lists.editAccessories}
              heading="Lo más común con este aparato"
              placeholder={
                common.length > 0 ? `Ej. ${common.join(', ')}` : 'Ej. cargador, control, funda'
              }
            />
          </div>
          {technicians.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label>¿Quién recibió? *</Label>
              <ChoiceChips
                label="Técnico que recibió"
                options={technicians.map((t) => ({ value: t.id, label: t.name }))}
                value={form.receivedById}
                onChange={(v) => setForm({ ...form, receivedById: v })}
              />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="warranty-notes">Notas (opcional)</Label>
            <Input
              id="warranty-notes"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <WhatsAppCheck
            checked={form.sendWhatsApp}
            onChange={(v) => setForm({ ...form, sendWhatsApp: v })}
            label="que ya se recibió"
            phone={phone}
          />
        </div>
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={missing} />
          <div className="flex gap-3 sm:ml-auto">
            <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
              Cancelar
            </Button>
            <Button
              size="lg"
              disabled={busy || missing.length > 0}
              onClick={async () => {
                setBusy(true)
                try {
                  await onConfirm({ ...form, accessories: cleanList(form.accessories) })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Creando…' : 'Crear nota de garantía'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Imprimir etiquetas                                                 */
/* ------------------------------------------------------------------ */

export function LabelsDialog({
  note,
  itemIds,
  onClose
}: Readonly<{ note: ServiceNote; itemIds: string[] | null; onClose: () => void }>): ReactElement {
  const items = itemIds ? note.items.filter((i) => itemIds.includes(i.id)) : note.items
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">
            {items.length === 1 ? 'Imprimir etiqueta' : 'Imprimir etiquetas'}
          </DialogTitle>
          <DialogDescription className="text-base">
            {items.map((i) => `${codeOf(note, i)} · ${deviceLabel(i)}`).join(' — ')}
          </DialogDescription>
        </DialogHeader>
        <PrintLabels
          noteId={note.id}
          itemIds={itemIds}
          count={items.length}
          primary
          autoFocus
          onPrinted={onClose}
        />
      </DialogContent>
    </Dialog>
  )
}
