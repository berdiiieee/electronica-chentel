import { useRef, type KeyboardEvent, type ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import { TABLE, TD, TH, THEAD } from '@/components/common/table-styles'
import { formatDate, formatMoney, formatPhone } from '@/lib/format'
import { useContainerRem } from '@/lib/use-container-rem'
import {
  daysLabel,
  daysSince,
  deviceLabel,
  isItemClosed,
  isItemWaitingPickup,
  LATE_DAYS,
  LONG_STAY_DAYS,
  OLD_IN_SHOP_DAYS,
  shownStatus
} from '@/lib/notes'
import type { ServiceNote } from '@/types'

/**
 * Franja y fondo de cada renglón según su estado (además de la etiqueta con ícono y palabra). El
 * fondo es claro a propósito: el texto se lee en negro (contraste de 4.5:1 o más).
 */
const ROW_TONE: Record<string, string> = {
  pending: 'border-l-amber-500 bg-amber-100/55',
  completed: 'border-l-blue-600 bg-blue-100/60',
  delivered: 'border-l-emerald-600 bg-emerald-50/70',
  unrepairable: 'border-l-gray-400 text-muted-foreground',
  declined: 'border-l-gray-400 text-muted-foreground',
  cancelled: 'border-l-red-500 text-muted-foreground',
  abandoned: 'border-l-stone-400 text-muted-foreground'
}

/**
 * Costo de la nota: el final si ya lo hay; si no, el de revisión (en gris, "rev."). Lo que regresó
 * por garantía y no se cobra dice "Garantía", no "$0.00".
 */
function CostCell({ note }: Readonly<{ note: ServiceNote }>): ReactElement {
  if (note.items.every((i) => i.rework && !Number(i.finalCost ?? i.estimatedCost)))
    return <span className="text-muted-foreground">Garantía</span>
  const finals = note.items.map((i) => i.finalCost).filter((v): v is number => v != null)
  if (finals.length) return <>{formatMoney(finals.reduce((a, b) => a + Number(b), 0))}</>
  const est = note.items.map((i) => i.estimatedCost).filter((v): v is number => v != null)
  if (!est.length) return <>—</>
  return (
    <span className="text-muted-foreground" title="Costo de revisión (todavía no hay costo final)">
      {formatMoney(est.reduce((a, b) => a + Number(b), 0))} rev.
    </span>
  )
}

/** Qué columnas caben. Las fijas en rem, para que crezcan con la letra. */
interface Columns {
  received: boolean
  receivedBy: boolean
  /** Aparato y falla juntos en una columna de dos renglones */
  merged: boolean
  /** Con muy poco espacio: el estado solo con su ícono, y al último sin teléfono */
  iconStatus?: boolean
  phone?: boolean
  /** Ancho (rem) de Cliente */
  client?: number
  /** Si ni así cabe: ancho mínimo (rem) y la tabla se desliza de lado */
  minWidth?: number
}

/** Lo mínimo para Aparato + Falla, y para la columna juntada */
const SPLIT_MIN = 26
const MERGED_MIN = 15
/** Anchos fijos: con palabra o solo el ícono del estado; Cliente normal o angosta; Teléfono */
const STATUS = 12.5
const STATUS_ICON = 5
/** Con "Entregar" en el renglón: con poco espacio queda solo el botón */
const STATUS_DELIVER = 7.25
const MARK = 3.25
const CLIENT = 14
const CLIENT_MIN = 11
const PHONE = 8.5

const ALL_COLUMNS: Columns = {
  received: true,
  receivedBy: true,
  merged: false,
  phone: true,
  client: CLIENT
}

/**
 * Con poco espacio se quitan primero "Recibió" y "Recibido" (la columna de días sigue
 * diciendo cuánto lleva), luego se juntan Aparato y Falla, después el estado se reduce a su
 * ícono de color y al último se quita el teléfono (sale en la nota). Antes se aplastaban
 * Aparato y Falla hasta no leerse nada, o había que deslizar la tabla para ver el estado.
 */
function columnsFor(
  width: number,
  { hideClient, marks, deliver }: { hideClient?: boolean; marks: boolean; deliver: boolean }
): Columns {
  const base = 7.5 + 7 + 8 + (marks ? MARK : 0) // ID, días y costo
  const fixed = base + STATUS + (hideClient ? 0 : CLIENT + PHONE)
  if (!width || width >= fixed + 14 + SPLIT_MIN) return ALL_COLUMNS
  if (width >= fixed + 7 + SPLIT_MIN) return { ...ALL_COLUMNS, receivedBy: false }
  const few: Columns = { ...ALL_COLUMNS, received: false, receivedBy: false }
  if (width >= fixed + SPLIT_MIN) return few
  if (width >= fixed + MERGED_MIN) return { ...few, merged: true }
  const icons: Columns = { ...few, merged: true, iconStatus: true }
  const small = base + (deliver ? STATUS_DELIVER : STATUS_ICON) + MERGED_MIN
  if (hideClient) return { ...icons, minWidth: width < small ? small : undefined }
  if (width >= small + CLIENT + PHONE) return icons
  if (width >= small + CLIENT_MIN + PHONE) return { ...icons, client: CLIENT_MIN }
  const least = small + CLIENT_MIN
  return {
    ...icons,
    client: CLIENT_MIN,
    phone: false,
    minWidth: width < least ? least : undefined
  }
}

export interface Marks {
  ids: ReadonlySet<string>
  onChange: (ids: ReadonlySet<string>) => void
}

/**
 * Tabla de notas: cada renglón es una nota (clic o Enter → detalle). El estado se
 * ve tres veces para no confundirse: franja de color, fondo y etiqueta con palabra.
 */
export function NotesTable({
  notes,
  hideClient,
  label,
  onDeliver,
  marks
}: Readonly<{
  notes: ServiceNote[]
  hideClient?: boolean
  label: string
  /** Con esto, lo que espera al cliente trae su botón "Entregar" */
  onDeliver?: (note: ServiceNote) => void
  /** Con esto, cada renglón trae una casilla */
  marks?: Marks
}>): ReactElement {
  const navigate = useNavigate()
  const th = TH
  const ref = useRef<HTMLTableElement>(null)
  const cols = columnsFor(useContainerRem(ref), {
    hideClient,
    marks: !!marks,
    deliver: !!onDeliver
  })
  const markedCount = marks ? notes.filter((n) => marks.ids.has(n.id)).length : 0

  return (
    <table
      ref={ref}
      className={TABLE}
      aria-label={label}
      style={cols.minWidth ? { minWidth: `${cols.minWidth}rem` } : undefined}
    >
      <colgroup>
        {marks && <col style={{ width: `${MARK}rem` }} />}
        <col className="w-[7.5rem]" />
        {cols.received && <col className="w-[7rem]" />}
        <col className="w-[7rem]" />
        {!hideClient && <col style={{ width: `${cols.client}rem` }} />}
        {!hideClient && cols.phone && <col style={{ width: `${PHONE}rem` }} />}
        <col />
        {!cols.merged && <col />}
        <col className="w-[8rem]" />
        {cols.receivedBy && <col className="w-[7rem]" />}
        <col
          style={{
            width: `${!cols.iconStatus ? STATUS : onDeliver ? STATUS_DELIVER : STATUS_ICON}rem`
          }}
        />
      </colgroup>
      <thead className={THEAD}>
        <tr>
          {marks && (
            <th className={th}>
              <Checkbox
                className="block size-6"
                aria-label="Marcar todas las de la lista"
                title="Marcar todas las de la lista"
                checked={
                  markedCount === 0 ? false : markedCount === notes.length || 'indeterminate'
                }
                onCheckedChange={(v) =>
                  marks.onChange(new Set(v === true ? notes.map((n) => n.id) : []))
                }
              />
            </th>
          )}
          <th className={th}>ID</th>
          {cols.received && <th className={th}>Recibido</th>}
          <th className={th} title="Días en el taller, o el día que se entregó">
            Días / entrega
          </th>
          {!hideClient && <th className={th}>Cliente</th>}
          {!hideClient && cols.phone && <th className={th}>Teléfono</th>}
          {cols.merged ? (
            <th className={th}>Aparato y falla</th>
          ) : (
            <>
              <th className={th}>Aparato</th>
              <th className={th}>Falla</th>
            </>
          )}
          <th className={cn(th, 'text-right')}>Costo</th>
          {cols.receivedBy && <th className={th}>Recibió</th>}
          <th className={th}>Estado</th>
        </tr>
      </thead>
      <tbody>
        {notes.map((n) => (
          <NoteTableRow
            key={n.id}
            note={n}
            hideClient={hideClient}
            cols={cols}
            onOpen={() => navigate(`/notes/${n.id}`)}
            onDeliver={onDeliver && (() => onDeliver(n))}
            marked={marks && marks.ids.has(n.id)}
            onMark={(on) => {
              const ids = new Set(marks?.ids)
              if (on) ids.add(n.id)
              else ids.delete(n.id)
              marks?.onChange(ids)
            }}
          />
        ))}
      </tbody>
    </table>
  )
}

function NoteTableRow({
  note,
  hideClient,
  cols,
  onOpen,
  onDeliver,
  marked,
  onMark
}: Readonly<{
  note: ServiceNote
  hideClient?: boolean
  cols: Columns
  onOpen: () => void
  onDeliver?: () => void
  /** Sin definir: esta lista no se marca */
  marked?: boolean
  onMark: (on: boolean) => void
}>): ReactElement {
  const items = note.items
  const single = items.length === 1
  const open = items.filter((i) => !isItemClosed(i))
  const inShop = note.status === 'pending' || note.status === 'completed'
  const days = daysSince(note.date)
  const late = inShop && days > LATE_DAYS
  const long = inShop && days > LONG_STAY_DAYS
  // Igual que el servidor: ya cuenta como "+90 días"
  const old = inShop && days >= OLD_IN_SHOP_DAYS
  // Con un solo aparato se muestra su estado exacto (por ejemplo "No tiene arreglo");
  // si ninguno lo recogieron, "Se quedó en el taller" en vez de "Cancelado"
  const status = single
    ? shownStatus(items[0])
    : items.every((i) => i.status === 'abandoned')
      ? 'abandoned'
      : note.status
  const td = TD
  const device = single
    ? deviceLabel(items[0]) || 'Aparato'
    : items.map((it) => deviceLabel(it)).join(' · ')
  const defects = items.map((it) => it.defect).join(' · ')
  const name = note.clientName ?? note.client?.name
  const phone = formatPhone(note.contactPhone ?? note.client?.phone)

  const deliverable = !!onDeliver && items.some(isItemWaitingPickup)

  function onKeyDown(e: KeyboardEvent<HTMLTableRowElement>): void {
    // La casilla y "Entregar" tienen su propio Enter
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen()
    }
  }

  return (
    <tr
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      className={cn(
        'cursor-pointer border-b border-l-[6px] border-border transition-[filter] last:border-b-0 hover:brightness-95 focus-visible:brightness-95 focus-visible:outline-none',
        ROW_TONE[status] ?? ROW_TONE[note.status]
      )}
    >
      {marked !== undefined && (
        // Toda la celda marca: con la casilla sola es fácil abrir la nota sin querer
        <td
          className={td}
          onClick={(e) => {
            e.stopPropagation()
            onMark(!marked)
          }}
        >
          <Checkbox
            className="block size-6"
            aria-label={`Marcar ${note.ticketNumber}`}
            checked={marked}
          />
        </td>
      )}
      <td className={cn(td, 'font-mono text-lg font-extrabold whitespace-nowrap')}>
        {note.ticketNumber}
      </td>
      {cols.received && <td className={cn(td, 'whitespace-nowrap')}>{formatDate(note.date)}</td>}
      <td className={cn(td, 'whitespace-nowrap')}>
        {inShop ? (
          <span
            className={cn(
              'flex w-fit items-center gap-1',
              old
                ? 'font-bold text-rose-700'
                : long
                  ? '-ml-1.5 rounded-md bg-orange-200 px-1.5 py-0.5 font-bold text-orange-950'
                  : late
                    ? 'font-bold text-amber-800'
                    : 'text-muted-foreground'
            )}
            title={
              old
                ? `Lleva más de ${OLD_IN_SHOP_DAYS} días sin entregarse`
                : long
                  ? `Lleva más de ${LONG_STAY_DAYS} días`
                  : late
                    ? `Lleva más de ${LATE_DAYS} días`
                    : undefined
            }
          >
            {long && <Clock className="size-4 shrink-0" aria-hidden />}
            {daysLabel(days)}
          </span>
        ) : (
          <span className="text-muted-foreground" title="Día que se entregó">
            {note.deliveredAt ? formatDate(note.deliveredAt) : '—'}
          </span>
        )}
      </td>
      {!hideClient && (
        <td
          className={cn(td, 'truncate font-semibold')}
          title={cols.phone ? name : `${name} · ${phone}`}
        >
          {name}
        </td>
      )}
      {!hideClient && cols.phone && (
        <td className={cn(td, 'font-mono whitespace-nowrap')}>{phone}</td>
      )}
      <td
        className={cn(td, !cols.merged && 'truncate')}
        title={[
          hideClient && note.clientName ? `${device} (a nombre de ${note.clientName})` : device,
          cols.merged ? defects : ''
        ]
          .filter(Boolean)
          .join(' — ')}
      >
        <div className={cn('truncate font-semibold', !cols.merged && 'inline')}>
          {hideClient && note.clientName && (
            <span className="mr-1.5 rounded bg-secondary px-1.5 text-sm font-medium text-muted-foreground">
              {note.clientName}
            </span>
          )}
          {!single && (
            <span className="mr-1.5 rounded bg-secondary px-1.5 text-sm font-bold">
              {items.length}
            </span>
          )}
          {device}
        </div>
        {cols.merged && <div className="truncate text-muted-foreground">{defects}</div>}
      </td>
      {!cols.merged && (
        <td className={cn(td, 'truncate text-muted-foreground')} title={defects}>
          {defects}
        </td>
      )}
      <td className={cn(td, 'text-right whitespace-nowrap')}>
        <CostCell note={note} />
      </td>
      {cols.receivedBy && (
        <td className={cn(td, 'truncate text-muted-foreground')}>{note.receivedBy?.name ?? '—'}</td>
      )}
      <td className={td}>
        <div className="flex items-center gap-2">
          {!(deliverable && cols.iconStatus) && (
            <StatusBadge status={status} iconOnly={cols.iconStatus || deliverable} />
          )}
          {deliverable && (
            <Button
              size="sm"
              title={`Entregar ${note.ticketNumber} al cliente`}
              onClick={(e) => {
                e.stopPropagation()
                onDeliver()
              }}
            >
              Entregar
            </Button>
          )}
        </div>
        {!single && open.length > 0 && open.length < items.length && (
          <span
            className="mt-0.5 block text-sm whitespace-nowrap text-muted-foreground"
            title={`Faltan ${open.length} de ${items.length}`}
          >
            {!cols.iconStatus && 'Faltan '}
            {open.length} de {items.length}
          </span>
        )}
      </td>
    </tr>
  )
}
