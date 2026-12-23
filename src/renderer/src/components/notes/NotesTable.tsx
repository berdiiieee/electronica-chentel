import type { KeyboardEvent, ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { StatusBadge } from '@/components/common/StatusBadge'
import { cn } from '@/lib/utils'
import { formatDate, formatMoney, formatPhone } from '@/lib/format'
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
  cancelled: 'border-l-red-400 text-muted-foreground'
}

/** Costo de la nota: el final si ya lo hay; si no, el de revisión ("aprox."). */
function costText(note: ServiceNote): string {
  const finals = note.items.map((i) => i.finalCost).filter((v): v is number => v != null)
  if (finals.length) return formatMoney(finals.reduce((a, b) => a + Number(b), 0))
  const est = note.items.map((i) => i.estimatedCost).filter((v): v is number => v != null)
  if (est.length) return `${formatMoney(est.reduce((a, b) => a + Number(b), 0))} aprox.`
  return '—'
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
  const th = 'px-3 py-2.5 text-left text-sm font-bold whitespace-nowrap text-muted-foreground'

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <table className="w-full table-fixed border-collapse text-base" aria-label={label}>
        <colgroup>
          <col className="w-[7.5rem]" />
          <col className="w-[7rem]" />
          <col className="w-[7rem]" />
          {!hideClient && <col className="w-[14rem]" />}
          {!hideClient && <col className="w-[8.5rem]" />}
          <col />
          <col />
          <col className="w-[8rem]" />
          <col className="w-[7rem]" />
          <col className="w-[12.5rem]" />
        </colgroup>
        <thead className="sticky top-0 z-10 border-b border-border bg-secondary">
          <tr>
            <th className={th}>ID</th>
            <th className={th}>Recibido</th>
            <th className={th} title="Días en el taller, o el día que se entregó">
              Días / entrega
            </th>
            {!hideClient && <th className={th}>Cliente</th>}
            {!hideClient && <th className={th}>Teléfono</th>}
            <th className={th}>Aparato</th>
            <th className={th}>Falla</th>
            <th className={cn(th, 'text-right')}>Costo</th>
            <th className={th}>Recibió</th>
            <th className={th}>Estado</th>
          </tr>
        </thead>
        <tbody>
          {notes.map((n) => (
            <NoteTableRow
              key={n.id}
              note={n}
              hideClient={hideClient}
              onOpen={() => navigate(`/notes/${n.id}`)}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function NoteTableRow({
  note,
  hideClient,
  onOpen
}: Readonly<{ note: ServiceNote; hideClient?: boolean; onOpen: () => void }>): ReactElement {
  const items = note.items
  const single = items.length === 1
  const open = items.filter((i) => !isItemClosed(i))
  const inShop = note.status === 'pending' || note.status === 'completed'
  const days = daysSince(note.date)
  const long = inShop && days > LONG_STAY_DAYS
  // Igual que el servidor: ya cuenta como "+90 días"
  const old = inShop && days >= OLD_IN_SHOP_DAYS
  // Con un solo aparato se muestra su estado exacto (por ejemplo "No tiene arreglo")
  const status = single ? items[0].status : note.status
  const td = 'px-3 py-2 align-middle'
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
      <td className={cn(td, 'whitespace-nowrap')}>{formatDate(note.date)}</td>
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
        className={cn(td, 'truncate font-semibold')}
        title={
          hideClient && note.clientName ? `${device} (a nombre de ${note.clientName})` : device
        }
      >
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
      </td>
      <td className={cn(td, 'truncate text-muted-foreground')} title={defects}>
        {defects}
      </td>
      <td className={cn(td, 'text-right whitespace-nowrap')}>{costText(note)}</td>
      <td className={cn(td, 'truncate text-muted-foreground')}>{note.receivedBy?.name ?? '—'}</td>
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
