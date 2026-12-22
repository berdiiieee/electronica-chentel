import { useState, type ReactElement } from 'react'
import { MessageCircle, TriangleAlert } from 'lucide-react'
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
import { PrintLabels } from '@/components/notes/PrintLabels'
import { MissingFields } from '@/components/common/MissingFields'
import { MoneyInput } from '@/components/common/MoneyInput'
import { formatMoney } from '@/lib/format'
import { codeOf, deviceLabel, isItemClosed } from '@/lib/notes'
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
  label: string
  phone: boolean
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
      <MessageCircle className="size-5 text-success" aria-hidden />
      {label}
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
  const hasPhone = !!note.client?.phone
  const [form, setForm] = useState<ReadyInput>({
    workNotes: '',
    finalCost: item.finalCost?.toString() ?? '',
    repairedById: item.repairedById ?? defaultTechnician,
    sendWhatsApp: hasPhone
  })
  const [busy, setBusy] = useState(false)
  const missing: string[] = []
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
                placeholder={item.estimatedCost !== null ? String(item.estimatedCost) : '0'}
              />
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
            label="Avisar al cliente por WhatsApp que ya está listo"
            phone={hasPhone}
          />
        </div>
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={missing} />
          <div className="flex gap-3">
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
/*  Entregar uno o varios                                              */
/* ------------------------------------------------------------------ */

export interface DeliverInput {
  itemIds: string[]
  warrantyDays: string
  finalCost: string
  sendWhatsApp: boolean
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
  const hasPhone = !!note.client?.phone
  const candidates = note.items.filter((i) => !isItemClosed(i))
  const [selected, setSelected] = useState<string[]>(preselect)
  const [days, setDays] = useState(String(warrantyDays))
  const [sendWhatsApp, setSendWhatsApp] = useState(hasPhone)
  const single = selected.length === 1 ? candidates.find((c) => c.id === selected[0]) : null
  // El costo final se pone en "Marcar como listo"; aquí solo se pide si quedó sin poner
  const askCost = !!single && single.finalCost === null && single.status !== 'unrepairable'
  const [finalCost, setFinalCost] = useState('')
  const [busy, setBusy] = useState(false)
  const chosen = candidates.filter((c) => selected.includes(c.id))
  const repaired = chosen.filter((c) => c.status !== 'unrepairable')
  const stillInShop = chosen.filter((c) => c.status === 'pending')
  const withCost = chosen.filter((c) => c.finalCost !== null)
  const toCharge = withCost.reduce((sum, c) => sum + (c.finalCost ?? 0), 0)

  function toggle(id: string, on: boolean): void {
    setSelected((s) => (on ? [...s, id] : s.filter((x) => x !== id)))
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Entregar al cliente</DialogTitle>
          <DialogDescription className="text-base">
            {note.client?.name} · {note.ticketNumber}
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
            {candidates.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border px-4 py-3 text-base has-[:checked]:border-foreground">
                  <Checkbox
                    checked={selected.includes(c.id)}
                    onCheckedChange={(v) => toggle(c.id, v === true)}
                    className="size-6"
                  />
                  <span className="font-mono font-bold">{codeOf(note, c)}</span>
                  <span className="min-w-0 flex-1 truncate">{deviceLabel(c)}</span>
                  <span className="text-muted-foreground">
                    {c.status === 'pending'
                      ? 'En taller'
                      : c.status === 'unrepairable'
                        ? 'Sin arreglo'
                        : 'Listo'}
                  </span>
                  {c.finalCost !== null && (
                    <span className="w-28 text-right font-semibold">
                      {formatMoney(c.finalCost)}
                    </span>
                  )}
                </label>
              </li>
            ))}
          </ul>
          {stillInShop.length > 0 && (
            <p className="flex items-center gap-2 rounded-lg bg-secondary px-4 py-2 text-base">
              <TriangleAlert className="size-5 shrink-0 text-warning" aria-hidden />
              {stillInShop.map((c) => codeOf(note, c)).join(', ')} no se ha marcado como listo; se
              entregará como reparado.
            </p>
          )}
          <div className="grid grid-cols-2 gap-4">
            {repaired.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="deliver-days">Días de garantía</Label>
                <Input
                  id="deliver-days"
                  type="number"
                  min="0"
                  max="730"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />
              </div>
            )}
            {askCost && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="deliver-cost">Costo final</Label>
                <MoneyInput
                  id="deliver-cost"
                  value={finalCost}
                  onChange={setFinalCost}
                  placeholder={single?.estimatedCost != null ? String(single.estimatedCost) : '0'}
                />
                <p className="text-sm text-muted-foreground">No se puso al marcarlo listo.</p>
              </div>
            )}
          </div>
          {withCost.length > 0 && (
            <p className="text-lg">
              A cobrar: <strong>{formatMoney(toCharge)}</strong>
              {withCost.length < chosen.length && (
                <span className="text-base text-muted-foreground">
                  {' '}
                  (sin contar{' '}
                  {chosen
                    .filter((c) => c.finalCost === null)
                    .map((c) => codeOf(note, c))
                    .join(', ')}
                  , {chosen.length - withCost.length === 1 ? 'que no tiene' : 'que no tienen'} costo
                  final)
                </span>
              )}
            </p>
          )}
          <WhatsAppCheck
            checked={sendWhatsApp}
            onChange={setSendWhatsApp}
            label="Mandar aviso de entregado por WhatsApp"
            phone={hasPhone}
          />
        </div>
        <DialogFooter className="gap-3">
          <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button
            size="lg"
            disabled={busy || chosen.length === 0}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm({
                  itemIds: chosen.map((c) => c.id),
                  warrantyDays: days,
                  finalCost: askCost ? finalCost : '',
                  sendWhatsApp
                })
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy
              ? 'Entregando…'
              : chosen.length > 1
                ? `Entregar ${chosen.length} aparatos`
                : 'Entregar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Garantía                                                           */
/* ------------------------------------------------------------------ */

export function WarrantyDialog({
  note,
  item,
  onCancel,
  onConfirm
}: Readonly<{
  note: ServiceNote
  item: NoteItem
  onCancel: () => void
  onConfirm: (defect: string, notes: string) => Promise<void>
}>): ReactElement {
  const [defect, setDefect] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className={WIDE}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Entrada por garantía</DialogTitle>
          <DialogDescription className="text-base">
            Se hace una nota nueva para {deviceLabel(item)} ({codeOf(note, item)}), sin costo de
            revisión.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="warranty-defect">¿Qué falla tiene ahora? *</Label>
            <Input
              id="warranty-defect"
              autoFocus
              value={defect}
              onChange={(e) => setDefect(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="warranty-notes">Notas</Label>
            <Input id="warranty-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="gap-3">
          <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button
            size="lg"
            disabled={busy || !defect.trim()}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm(defect.trim(), notes.trim())
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Creando…' : 'Crear nota de garantía'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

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
