import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { InfoBar } from '@/components/common/InfoBar'
import { StatusBadge } from '@/components/common/StatusBadge'
import { api } from '@/lib/api'
import {
  daysLabel,
  daysSince,
  deviceLabel,
  isItemClosed,
  isItemWaitingPickup,
  shownStatus
} from '@/lib/notes'
import type { NotePage, ServiceNote } from '@/types'

/** Los demás se ven en su ficha: con todos, el aviso tapaba la nota que se está haciendo */
const SHOWN_IN_SHOP = 5

/**
 * "Ya tiene equipos aquí": muchas veces el cliente viene a recoger, no a dejar. Así no
 * se hace una nota de más (y se ve si alguno ya está listo para entregar).
 */
export function AlreadyInShop({
  clientId,
  name
}: Readonly<{
  clientId: string
  /** Si no es la ficha de quien viene (dio el teléfono de otra persona), de quién es */
  name?: string
}>): ReactElement | null {
  const [notes, setNotes] = useState<ServiceNote[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    api<NotePage>(`/service-notes?clientId=${encodeURIComponent(clientId)}&limit=50`)
      .then((page) => {
        if (!alive) return
        setNotes(page.notes.filter((n) => n.status === 'pending' || n.status === 'completed'))
        setFailed(false)
      })
      .catch(() => {
        if (!alive) return
        setNotes([])
        setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [clientId])
  if (failed)
    return <InfoBar>No se pudo revisar si ya tiene equipos aquí: míralo en sus notas.</InfoBar>
  if (notes.length === 0) return null
  const items = notes.flatMap((n) =>
    n.items.filter((i) => !isItemClosed(i)).map((i) => ({ note: n, item: i }))
  )
  const ready = items.filter((x) => isItemWaitingPickup(x.item)).length
  return (
    <InfoBar
      tone="warning"
      title={`${name ? `${name} ya` : 'Ya'} tiene ${items.length === 1 ? '1 equipo' : `${items.length} equipos`} aquí${
        ready > 0 ? ` (${ready === 1 ? '1 listo' : `${ready} listos`} para entregar)` : ''
      }. ¿Viene a recoger?`}
      details={
        <ul className="flex flex-col gap-1.5">
          {items.slice(0, SHOWN_IN_SHOP).map(({ note, item }) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
              <span className="font-mono font-bold">
                {note.items.length > 1 ? `${note.ticketNumber}-${item.letter}` : note.ticketNumber}
              </span>
              <span className="min-w-0 truncate">{deviceLabel(item) || 'Aparato'}</span>
              <StatusBadge status={shownStatus(item)} />
              <span className="text-muted-foreground">{daysLabel(daysSince(note.date))}</span>
              <Link
                to={`/notes/${note.id}`}
                className="ml-auto font-semibold text-foreground underline underline-offset-4"
              >
                Abrir nota
              </Link>
            </li>
          ))}
          {items.length > SHOWN_IN_SHOP && (
            <li className="text-base">
              <Link
                to={`/clients/${clientId}`}
                className="font-semibold text-foreground underline underline-offset-4"
              >
                Ver los {items.length} en su ficha
              </Link>
            </li>
          )}
        </ul>
      }
    />
  )
}
