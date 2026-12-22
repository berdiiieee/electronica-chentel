import type { ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { StatusBadge } from '@/components/common/StatusBadge'
import { cn } from '@/lib/utils'
import { formatDate, formatPhone } from '@/lib/format'
import { daysLabel, daysSince, deviceLabel, isItemClosed, LONG_STAY_DAYS } from '@/lib/notes'
import type { ServiceNote } from '@/types'

/**
 * Renglón de una nota: ID y cliente, aparato(s) y falla, días en el taller
 * (más de 15 en negritas con reloj, sin color) y estado. Clic → detalle.
 */
export function NoteRow({
  note,
  hideClient
}: Readonly<{ note: ServiceNote; hideClient?: boolean }>): ReactElement {
  const items = note.items
  const single = items.length === 1
  const open = items.filter((i) => !isItemClosed(i))
  const inShop = note.status === 'pending' || note.status === 'completed'
  const days = daysSince(note.date)
  const long = inShop && days > LONG_STAY_DAYS
  // Con un solo aparato se muestra su estado exacto (por ejemplo "No tiene arreglo")
  const badgeStatus = single ? items[0].status : note.status

  return (
    <Link
      to={`/notes/${note.id}`}
      className="grid grid-cols-[11rem_minmax(0,1fr)_8.5rem_13rem] items-center gap-5 rounded-xl border border-border bg-card px-5 py-4 transition-colors hover:border-primary/50 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
    >
      <div className="min-w-0">
        <p className="font-mono text-xl font-extrabold text-foreground">{note.ticketNumber}</p>
        {hideClient ? (
          <p className="text-base text-muted-foreground">{formatDate(note.date)}</p>
        ) : (
          <>
            <p className="truncate text-base font-semibold text-foreground">{note.client?.name}</p>
            <p className="text-base text-muted-foreground">{formatPhone(note.client?.phone)}</p>
          </>
        )}
      </div>

      <div className="min-w-0 text-base">
        {single ? (
          <>
            <p className="truncate text-lg font-semibold text-foreground">
              {deviceLabel(items[0]) || 'Aparato'}
            </p>
            <p className="truncate text-muted-foreground">{items[0].defect}</p>
          </>
        ) : (
          <>
            <p className="text-lg font-semibold text-foreground">{items.length} aparatos</p>
            <ul className="text-muted-foreground">
              {items.slice(0, 3).map((it) => (
                <li key={it.id} className="flex min-w-0 gap-2">
                  <span className="w-5 shrink-0 text-center font-bold text-foreground">
                    {it.letter}
                  </span>
                  <span className="truncate">
                    {deviceLabel(it)} · {it.defect}
                  </span>
                </li>
              ))}
              {items.length > 3 && <li>y {items.length - 3} más…</li>}
            </ul>
          </>
        )}
      </div>

      <div className="text-base">
        {inShop ? (
          <p
            className={cn(
              'flex items-center gap-1.5',
              long ? 'font-bold text-foreground' : 'text-muted-foreground'
            )}
            title={`Llegó el ${formatDate(note.date)}`}
          >
            {long && <Clock className="size-5 shrink-0" aria-hidden />}
            {daysLabel(days)}
          </p>
        ) : (
          <p className="text-muted-foreground">{formatDate(note.deliveredAt ?? note.date)}</p>
        )}
      </div>

      <div className="flex flex-col items-start gap-1">
        <StatusBadge status={badgeStatus} />
        {!single && open.length > 0 && open.length < items.length && (
          <span className="text-sm text-muted-foreground">
            Faltan {open.length} de {items.length}
          </span>
        )}
      </div>
    </Link>
  )
}
