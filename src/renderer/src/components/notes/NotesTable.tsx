import { useRef, type KeyboardEvent, type ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { StatusBadge } from '@/components/common/StatusBadge'
import { cn } from '@/lib/utils'
import { TABLE, TD, TH, THEAD } from '@/components/common/table-styles'
import { formatDate, formatMoney, formatPhone } from '@/lib/format'
import { useContainerRem } from '@/lib/use-container-rem'
import {
  daysLabel,
  daysSince,
  deviceLabel,
  isItemClosed,
  LONG_STAY_DAYS,
  OLD_IN_SHOP_DAYS
} from '@/lib/notes'
import type { ServiceNote } from '@/types'

/** Franja de color a la izquierda de cada renglón según su estado (además de la etiqueta). */
const ROW_TONE: Record<string, string> = {
  pending: 'border-l-amber-400 bg-amber-50/40',
  completed: 'border-l-blue-500 bg-blue-50/60',
  delivered: 'border-l-emerald-500',
  unrepairable: 'border-l-gray-400 text-muted-foreground',
  cancelled: 'border-l-red-400 text-muted-foreground',
  abandoned: 'border-l-stone-400 text-muted-foreground'
}

/** Costo de la nota: el final si ya lo hay; si no, el de revisión (en gris, "rev."). */
function CostCell({ note }: Readonly<{ note: ServiceNote }>): ReactElement {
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
  /** Si ni así cabe: ancho mínimo (rem) y la tabla se desliza de lado */
  minWidth?: number
}

const ALL_COLUMNS: Columns = { received: true, receivedBy: true, merged: false }
/** Lo mínimo para Aparato + Falla, y para la columna juntada */
const SPLIT_MIN = 26
const MERGED_MIN = 15

/**
 * Con poco espacio se quitan primero "Recibió" y "Recibido" (la columna de días sigue
 * diciendo cuánto lleva) y luego se juntan Aparato y Falla. Antes se aplastaban
 * Aparato y Falla hasta no leerse nada.
 */
function columnsFor(width: number, hideClient?: boolean): Columns {
  const fixed = 7.5 + 7 + 8 + 12.5 + (hideClient ? 0 : 14 + 8.5)
  if (!width || width >= fixed + 14 + SPLIT_MIN) return ALL_COLUMNS
  if (width >= fixed + 7 + SPLIT_MIN) return { ...ALL_COLUMNS, receivedBy: false }
  if (width >= fixed + SPLIT_MIN) return { received: false, receivedBy: false, merged: false }
  return {
    received: false,
    receivedBy: false,
    merged: true,
    minWidth: width < fixed + MERGED_MIN ? fixed + MERGED_MIN : undefined
  }
}

/**
 * Tabla de notas: cada renglón es una nota (clic o Enter → detalle). El estado se
 * ve tres veces para no confundirse: franja de color, fondo y etiqueta con palabra.
 */
export function NotesTable({
  notes,
  hideClient,
  label
}: Readonly<{ notes: ServiceNote[]; hideClient?: boolean; label: string }>): ReactElement {
  const navigate = useNavigate()
  const th = TH
  const ref = useRef<HTMLTableElement>(null)
  const cols = columnsFor(useContainerRem(ref), hideClient)

  return (
    <table
      ref={ref}
      className={TABLE}
      aria-label={label}
      style={cols.minWidth ? { minWidth: `${cols.minWidth}rem` } : undefined}
    >
      <colgroup>
        <col className="w-[7.5rem]" />
        {cols.received && <col className="w-[7rem]" />}
        <col className="w-[7rem]" />
        {!hideClient && <col className="w-[14rem]" />}
        {!hideClient && <col className="w-[8.5rem]" />}
        <col />
        {!cols.merged && <col />}
        <col className="w-[8rem]" />
        {cols.receivedBy && <col className="w-[7rem]" />}
        <col className="w-[12.5rem]" />
      </colgroup>
      <thead className={THEAD}>
        <tr>
          <th className={th}>ID</th>
          {cols.received && <th className={th}>Recibido</th>}
          <th className={th} title="Días en el taller, o el día que se entregó">
            Días / entrega
          </th>
          {!hideClient && <th className={th}>Cliente</th>}
          {!hideClient && <th className={th}>Teléfono</th>}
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
  onOpen
}: Readonly<{
  note: ServiceNote
  hideClient?: boolean
  cols: Columns
  onOpen: () => void
}>): ReactElement {
  const items = note.items
  const single = items.length === 1
  const open = items.filter((i) => !isItemClosed(i))
  const inShop = note.status === 'pending' || note.status === 'completed'
  const days = daysSince(note.date)
  const long = inShop && days > LONG_STAY_DAYS
  // Igual que el servidor: ya cuenta como "+90 días"
  const old = inShop && days >= OLD_IN_SHOP_DAYS
  // Con un solo aparato se muestra su estado exacto (por ejemplo "No tiene arreglo");
  // si ninguno lo recogieron, "Se quedó en el taller" en vez de "Cancelado"
  const status = single
    ? items[0].status
    : items.every((i) => i.status === 'abandoned')
      ? 'abandoned'
      : note.status
  const td = TD
  const device = single
    ? deviceLabel(items[0]) || 'Aparato'
    : items.map((it) => deviceLabel(it)).join(' · ')
  const defects = items.map((it) => it.defect).join(' · ')
  const name = note.clientName ?? note.client?.name

  function onKeyDown(e: KeyboardEvent<HTMLTableRowElement>): void {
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
        'cursor-pointer border-b border-l-4 border-border transition-colors last:border-b-0 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none',
        ROW_TONE[status] ?? ROW_TONE[note.status]
      )}
    >
      <td className={cn(td, 'font-mono text-lg font-extrabold whitespace-nowrap')}>
        {note.ticketNumber}
      </td>
      {cols.received && <td className={cn(td, 'whitespace-nowrap')}>{formatDate(note.date)}</td>}
      <td className={cn(td, 'whitespace-nowrap')}>
        {inShop ? (
          <span
            className={cn(
              'flex items-center gap-1',
              old
                ? 'font-bold text-rose-700'
                : long
                  ? 'font-bold text-foreground'
                  : 'text-muted-foreground'
            )}
            title={
              old
                ? `Lleva más de ${OLD_IN_SHOP_DAYS} días sin entregarse`
                : long
                  ? `Lleva más de ${LONG_STAY_DAYS} días`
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
        <td className={cn(td, 'truncate font-semibold')} title={name}>
          {name}
        </td>
      )}
      {!hideClient && (
        <td className={cn(td, 'font-mono whitespace-nowrap')}>
          {formatPhone(note.contactPhone ?? note.client?.phone)}
        </td>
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
        <StatusBadge status={status} />
        {!single && open.length > 0 && open.length < items.length && (
          <span className="mt-0.5 block text-sm text-muted-foreground">
            Faltan {open.length} de {items.length}
          </span>
        )}
      </td>
    </tr>
  )
}
