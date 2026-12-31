import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import {
  Archive,
  Ban,
  CircleCheckBig,
  CircleX,
  HandCoins,
  MoreHorizontal,
  PackageCheck,
  Pencil,
  Printer,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Undo2
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Autocomplete } from '@/components/common/Autocomplete'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { ListAutocomplete } from '@/components/common/ListAutocomplete'
import { MoneyInput } from '@/components/common/MoneyInput'
import { StatusBadge } from '@/components/common/StatusBadge'
import { cn } from '@/lib/utils'
import { formatDate, formatMoney } from '@/lib/format'
import {
  codeOf,
  daysLeftText,
  deviceLabel,
  isItemClosed,
  isItemWaitingPickup,
  shownStatus
} from '@/lib/notes'
import { Link } from 'react-router-dom'
import type { NoteItem, Technician } from '@/types'
import { TEXTAREA_CLASS } from './styles'
import { useDeviceLists, useDeviceTypes } from './device-lists'
import { MENU_ITEM } from '@/components/common/menu'

export type ItemAction =
  | 'ready'
  | 'deliver'
  | 'unrepairable'
  | 'declined'
  | 'undo-deliver'
  | 'cancel'
  | 'back-to-shop'
  | 'labels'
  | 'warranty'
  | 'keep'
  | 'remove'

export interface ItemEdit {
  deviceType: string
  brand: string
  model: string
  serialNumber: string
  defect: string
  notes: string
  accessories: string
  estimatedCost: string
  finalCost: string
  workDone: string
  repairedById: string | null
}

function editOf(item: NoteItem): ItemEdit {
  return {
    deviceType: item.deviceType ?? '',
    brand: item.brand,
    model: item.model ?? '',
    serialNumber: item.serialNumber ?? '',
    defect: item.defect,
    notes: item.notes ?? '',
    accessories: item.accessories ?? '',
    estimatedCost: item.estimatedCost?.toString() ?? '',
    finalCost: item.finalCost?.toString() ?? '',
    workDone: item.workDone ?? '',
    repairedById: item.repairedById
  }
}

interface ItemCardProps {
  item: NoteItem
  /** ID-1012 o ID-1012-A */
  code: string
  /** Cuándo se recibió (la fecha de la nota), para el avance */
  receivedAt: string
  /** Muestra la letra y "Quitar" (la nota tiene varios aparatos) */
  multi: boolean
  /** Con un solo aparato todo va en esta tarjeta: el encabezado de la nota (ID, estado, cliente)… */
  noteHeader?: ReactNode
  /** …y lo de la nota en este mismo "Más" */
  noteMenu?: ReactNode
  technicians: Technician[]
  busy: boolean
  /** Su botón negro es el de la tecla F9 */
  mainKey: boolean
  onAction: (action: ItemAction) => void
  onSave: (patch: Partial<ItemEdit>) => Promise<boolean>
  /** Qué pasó con su último aviso y qué hacer si no salió */
  notice: ReactNode
  /** Avisa si se está editando (para no recargar encima de lo que se escribe) */
  onEditingChange: (editing: boolean) => void
  /** Avisa si hay cambios sin guardar (para preguntar antes de salir). Debe ser estable */
  onUnsaved: (itemId: string, unsaved: boolean) => void
}

/**
 * Un aparato de la nota: datos, avance (Recibido → Listo → Entregado), un
 * botón grande con el siguiente paso y el menú "Más" con todo lo demás.
 */
export function ItemCard({
  item,
  code,
  receivedAt,
  multi,
  noteHeader,
  noteMenu,
  technicians,
  busy,
  mainKey,
  notice,
  onAction,
  onSave,
  onEditingChange,
  onUnsaved
}: Readonly<ItemCardProps>): ReactElement {
  const [edit, setEdit] = useState<ItemEdit | null>(null)
  const [saving, setSaving] = useState(false)
  // Hora de referencia para la garantía (se calcula una vez por tarjeta)
  const [now] = useState(() => Date.now())
  const closed = isItemClosed(item)
  const waiting = isItemWaitingPickup(item)
  // Si ha regresado por garantía, vale la de su última entrega
  const later = item.warrantyNow && item.warrantyNow.itemId !== item.id ? item.warrantyNow : null
  const backInShop = item.warrantyNow?.inShop
  const warranty = later ?? item.warranty
  const warrantyActive = !!warranty?.isActive && new Date(warranty.endDate).getTime() > now

  const unsaved = edit !== null && JSON.stringify(edit) !== JSON.stringify(editOf(item))
  useEffect(() => {
    onUnsaved(item.id, unsaved)
    return () => onUnsaved(item.id, false)
  }, [item.id, unsaved, onUnsaved])

  function startEdit(): void {
    setEdit(editOf(item))
    onEditingChange(true)
  }

  function stopEdit(): void {
    setEdit(null)
    onEditingChange(false)
  }

  async function save(): Promise<void> {
    if (!edit) return
    const original = editOf(item)
    // Solo se manda lo que cambió
    const patch = Object.fromEntries(
      (Object.keys(edit) as (keyof ItemEdit)[])
        .filter((k) => edit[k] !== original[k])
        .map((k) => [k, edit[k]])
    ) as Partial<ItemEdit>
    if (Object.keys(patch).length === 0) return stopEdit()
    setSaving(true)
    const ok = await onSave(patch)
    setSaving(false)
    if (ok) stopEdit()
  }

  const next = nextStep(item)

  return (
    <article
      aria-label={`Aparato ${code}`}
      className="shrink-0 overflow-hidden rounded-2xl border border-border bg-card"
    >
      {/* Encabezado: código, aparato y estado */}
      {noteHeader && <div className="border-b border-border px-6 py-5">{noteHeader}</div>}
      <header
        className={cn(
          'flex items-start gap-4 px-6',
          noteHeader ? 'pt-4' : 'border-b border-border py-4'
        )}
      >
        {multi && (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-xl font-extrabold text-background">
            {item.letter}
          </span>
        )}
        <div className="min-w-0 flex-1">
          {!noteHeader && (
            <p className="font-mono text-base font-bold text-muted-foreground">{code}</p>
          )}
          <h2 className="text-xl font-bold text-foreground">{deviceLabel(item) || 'Aparato'}</h2>
          <p className="text-lg text-foreground">
            <span className="text-muted-foreground">Falla:</span> {item.defect}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {!noteHeader && <StatusBadge status={shownStatus(item)} className="text-base" />}
          {item.rework && <span className="text-sm font-semibold text-foreground">Garantía</span>}
        </div>
      </header>

      <div className="flex flex-col gap-5 px-6 py-5">
        <Progress item={item} receivedAt={receivedAt} />
        {waiting && notice}

        {edit ? (
          <EditForm edit={edit} setEdit={setEdit} technicians={technicians} />
        ) : (
          <dl className="grid grid-cols-3 gap-x-6 gap-y-3 text-base">
            <Info label="Marca">{item.brand}</Info>
            <Info label="Modelo">{item.model}</Info>
            <Info label="Número de serie">{item.serialNumber}</Info>
            <Info label="Costo de revisión">
              {item.estimatedCost !== null ? formatMoney(item.estimatedCost) : null}
            </Info>
            <Info label="Costo final">
              {item.finalCost !== null ? formatMoney(item.finalCost) : null}
            </Info>
            <Info label="Reparó">{item.repairedBy?.name}</Info>
            {item.accessories && (
              <Info label="Dejó con el aparato" wide>
                <span className="font-semibold">{item.accessories}</span>
              </Info>
            )}
            {item.notes && (
              <Info label="Notas" wide>
                {item.notes}
              </Info>
            )}
            {item.partUses && item.partUses.length > 0 && (
              <Info label="Piezas usadas (de Partes)" wide>
                <PartsUsed uses={item.partUses} />
              </Info>
            )}
            {item.workDone && (
              <Info label="Trabajo realizado" wide>
                <span className="whitespace-pre-line">{item.workDone}</span>
              </Info>
            )}
            {item.warranty && warranty && (
              <Info label="Garantía" wide>
                {warrantyActive
                  ? `Hasta el ${formatDate(warranty.endDate)} (${daysLeftText(warranty.endDate)})`
                  : `Venció el ${formatDate(warranty.endDate)}`}
                {later && (
                  <>
                    , la de su última entrega (<NoteLink id={later.noteId}>{later.code}</NoteLink>)
                  </>
                )}
                {backInShop && (
                  <>
                    . Ya está en el taller:{' '}
                    <NoteLink id={backInShop.noteId}>{backInShop.code}</NoteLink>
                  </>
                )}
              </Info>
            )}
            {item.originalItem && (
              <Info label="Reingreso de" wide>
                {codeOf(item.originalItem.note, item.originalItem)}
              </Info>
            )}
          </dl>
        )}

        {/* Acciones */}
        {edit ? (
          <div className="flex justify-end gap-3">
            <Button variant="outline" size="lg" onClick={stopEdit} disabled={saving}>
              Cancelar
            </Button>
            <Button
              size="lg"
              data-main-key={mainKey || undefined}
              onClick={() => void save()}
              disabled={saving}
            >
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {next && (
              <Button
                size="lg"
                data-main-key={mainKey || undefined}
                className="h-14 px-6 text-lg"
                disabled={busy}
                onClick={() => onAction(next.action)}
              >
                <next.icon className="size-6" aria-hidden /> {next.label}
              </Button>
            )}
            {item.status === 'pending' && (
              <Button
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => onAction('unrepairable')}
              >
                <Ban aria-hidden /> No tiene arreglo
              </Button>
            )}
            {item.status === 'pending' && (
              <Button
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => onAction('declined')}
              >
                <HandCoins aria-hidden /> El cliente no quiso
              </Button>
            )}
            <Button variant="outline" size="lg" disabled={busy} onClick={() => onAction('labels')}>
              <Printer aria-hidden /> Etiqueta
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="lg" className="ml-auto" disabled={busy}>
                  <MoreHorizontal aria-hidden /> Más
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-64">
                <DropdownMenuItem className={MENU_ITEM} onSelect={startEdit}>
                  <Pencil aria-hidden /> Editar datos del aparato
                </DropdownMenuItem>
                {item.status === 'delivered' && (
                  <DropdownMenuItem
                    className={MENU_ITEM}
                    disabled={!warrantyActive || !!backInShop}
                    onSelect={() => onAction('warranty')}
                  >
                    <ShieldCheck aria-hidden />
                    {backInShop
                      ? `Ya está en el taller por garantía: ${backInShop.code}`
                      : warrantyActive
                        ? 'Entrada por garantía'
                        : 'Garantía vencida'}
                  </DropdownMenuItem>
                )}
                {item.deliveredAt && (
                  <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('undo-deliver')}>
                    <Undo2 aria-hidden /> Se entregó por error…
                  </DropdownMenuItem>
                )}
                {(waiting || item.status === 'cancelled' || item.status === 'abandoned') && (
                  <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('back-to-shop')}>
                    <Undo2 aria-hidden /> Regresar al taller
                  </DropdownMenuItem>
                )}
                {!closed && (
                  <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('keep')}>
                    <Archive aria-hidden /> No lo recogieron: se queda en el taller…
                  </DropdownMenuItem>
                )}
                {!closed && (
                  <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('cancel')}>
                    <CircleX aria-hidden /> Cancelar (se hizo por error)…
                  </DropdownMenuItem>
                )}
                {noteMenu && <DropdownMenuSeparator />}
                {noteMenu}
                {multi && !item.deliveredAt && item.status !== 'delivered' && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className={MENU_ITEM}
                      variant="destructive"
                      onSelect={() => onAction('remove')}
                    >
                      <Trash2 aria-hidden /> Quitar este aparato de la nota
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
    </article>
  )
}

function nextStep(
  item: NoteItem
): { action: ItemAction; label: string; icon: typeof CircleCheckBig } | null {
  if (item.status === 'pending')
    return { action: 'ready', label: 'Marcar como listo', icon: CircleCheckBig }
  if (item.status === 'completed')
    return { action: 'deliver', label: 'Entregar', icon: PackageCheck }
  if (item.status === 'unrepairable' && !item.deliveredAt)
    return { action: 'deliver', label: 'Devolver al cliente', icon: RotateCcw }
  return null
}

/** "2 × Flyback · 1 × Capacitor 1000 µF — $95.00 en piezas" (juntas las del mismo nombre) */
function PartsUsed({ uses }: Readonly<{ uses: NonNullable<NoteItem['partUses']> }>): ReactElement {
  const byName = new Map<string, number>()
  for (const u of uses) byName.set(u.partName, (byName.get(u.partName) ?? 0) + u.quantity)
  const cost = uses.reduce((sum, u) => sum + u.quantity * (u.unitCost ?? 0), 0)
  const unknown = uses.some((u) => u.unitCost === null)
  return (
    <>
      {[...byName].map(([name, n]) => `${n} × ${name}`).join(' · ')}
      {cost > 0 && (
        <span className="text-muted-foreground">
          {' '}
          — {formatMoney(cost)} en piezas{unknown ? ' (algunas sin costo)' : ''}
        </span>
      )}
    </>
  )
}

function Progress({
  item,
  receivedAt
}: Readonly<{ item: NoteItem; receivedAt: string }>): ReactElement {
  if (item.status === 'cancelled') {
    return (
      <p className="rounded-lg bg-secondary px-4 py-2 text-base text-muted-foreground">
        Cancelado: se anotó por error.
      </p>
    )
  }
  if (item.status === 'abandoned') {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-secondary px-4 py-2 text-base text-foreground">
        <Archive className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        No lo recogieron: se quedó en el taller
        {item.abandonedAt ? ` el ${formatDate(item.abandonedAt)}` : ''}.
      </p>
    )
  }
  const unrepairable = item.status === 'unrepairable'
  const steps = unrepairable
    ? ['Recibido', item.declined ? 'No quiso reparar' : 'No tiene arreglo', 'Devuelto']
    : ['Recibido', 'Listo', 'Entregado']
  let current = 0
  if (item.status === 'completed' || unrepairable) current = 1
  if (item.status === 'delivered' || (unrepairable && item.deliveredAt)) current = 2
  // La fecha de cada paso (las notas de antes de esta versión pueden no tener la de "Listo")
  const dates = [receivedAt, item.readyAt ?? null, item.deliveredAt]
  return (
    <ol className="flex items-center" aria-label="Avance">
      {steps.map((s, i) => {
        const done = i <= current
        return (
          <li key={s} className="flex flex-1 items-center last:flex-none">
            <span
              className={cn(
                'flex items-center gap-2 text-base font-semibold whitespace-nowrap',
                done ? 'text-foreground' : 'text-muted-foreground'
              )}
              aria-current={i === current ? 'step' : undefined}
            >
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-full border-2 text-sm font-bold',
                  done ? 'border-foreground bg-foreground text-background' : 'border-input bg-card'
                )}
                aria-hidden
              >
                {done ? '✓' : i + 1}
              </span>
              <span className="flex flex-col leading-tight">
                {s}
                {done && dates[i] && (
                  <span className="text-sm font-normal text-muted-foreground">
                    {formatDate(dates[i])}
                  </span>
                )}
              </span>
            </span>
            {i < steps.length - 1 && (
              <span
                className={cn('mx-3 h-0.5 flex-1', i < current ? 'bg-foreground' : 'bg-border')}
                aria-hidden
              />
            )}
          </li>
        )
      })}
    </ol>
  )
}

function NoteLink({ id, children }: Readonly<{ id: string; children: ReactNode }>): ReactElement {
  return (
    <Link
      to={`/notes/${id}`}
      className="font-semibold underline underline-offset-4 hover:text-primary-hover"
    >
      {children}
    </Link>
  )
}

function Info({
  label,
  wide,
  children
}: Readonly<{ label: string; wide?: boolean; children: ReactNode }>): ReactElement {
  const empty = children === null || children === undefined || children === ''
  return (
    <div className={cn('min-w-0', wide && 'col-span-3')}>
      <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
      <dd className={cn('text-foreground', empty && 'text-muted-foreground')}>
        {empty ? '—' : children}
      </dd>
    </div>
  )
}

function EditForm({
  edit,
  setEdit,
  technicians
}: Readonly<{
  edit: ItemEdit
  setEdit: (e: ItemEdit) => void
  technicians: Technician[]
}>): ReactElement {
  const types = useDeviceTypes()
  const lists = useDeviceLists(types.resolve(edit.deviceType) ?? edit.deviceType)
  const common = lists.accessories.slice(0, 3)
  const cost = (key: 'estimatedCost' | 'finalCost', label: string): ReactElement => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`edit-${key}`}>{label}</Label>
      <MoneyInput
        id={`edit-${key}`}
        value={edit[key]}
        onChange={(v) => setEdit({ ...edit, [key]: v })}
      />
    </div>
  )
  const field = (key: keyof ItemEdit, label: string): ReactElement => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`edit-${key}`}>{label}</Label>
      <Input
        id={`edit-${key}`}
        value={(edit[key] as string) ?? ''}
        onChange={(e) => setEdit({ ...edit, [key]: e.target.value })}
      />
    </div>
  )
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="edit-deviceType">Aparato</Label>
          <Autocomplete
            id="edit-deviceType"
            value={edit.deviceType}
            onChange={(deviceType) => setEdit({ ...edit, deviceType })}
            suggestions={types.names}
            searchText={types.searchText}
            edit={types.edit}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="edit-brand">Marca *</Label>
          <Autocomplete
            id="edit-brand"
            value={edit.brand}
            onChange={(brand) => setEdit({ ...edit, brand })}
            suggestions={lists.brands}
            edit={lists.editBrands}
          />
        </div>
        {field('model', 'Modelo')}
        {field('serialNumber', 'Número de serie')}
        {cost('estimatedCost', 'Costo de revisión')}
        {cost('finalCost', 'Costo final')}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="edit-defect">Falla *</Label>
        <Autocomplete
          id="edit-defect"
          value={edit.defect}
          onChange={(defect) => setEdit({ ...edit, defect })}
          suggestions={lists.defects}
          edit={lists.editDefects}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="edit-accessories">Dejó con el aparato</Label>
        <ListAutocomplete
          id="edit-accessories"
          value={edit.accessories}
          onChange={(v) => setEdit({ ...edit, accessories: v })}
          suggestions={lists.accessories}
          edit={lists.editAccessories}
          heading="Lo más común con este aparato"
          placeholder={
            common.length > 0 ? `Ej. ${common.join(', ')}` : 'Ej. cargador, control, funda'
          }
        />
      </div>
      {field('notes', 'Notas')}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="edit-workDone">Trabajo realizado</Label>
        <textarea
          id="edit-workDone"
          className={TEXTAREA_CLASS}
          value={edit.workDone}
          onChange={(e) => setEdit({ ...edit, workDone: e.target.value })}
        />
      </div>
      {technicians.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label>¿Quién lo reparó?</Label>
          <ChoiceChips
            label="Técnico que reparó"
            options={technicians.map((t) => ({ value: t.id, label: t.name }))}
            value={edit.repairedById}
            onChange={(v) => setEdit({ ...edit, repairedById: v })}
          />
        </div>
      )}
    </div>
  )
}
