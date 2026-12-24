import type { ReactElement } from 'react'
import { UserRound } from 'lucide-react'
import { formatPhone } from '@/lib/format'
import { isNumber, matchRank, queryWords } from '@/lib/match'
import { clientPhones, phoneFor, type ClientRecord } from '@/lib/note-client'
import { lastDeviceText } from '@/lib/notes'

/** Un cliente de la lista, con lo que ayuda a distinguirlo de los que se llaman igual. */
export function ClientOption({
  client,
  query
}: Readonly<{ client: ClientRecord; query: string }>): ReactElement {
  // Si salió por otro de sus nombres se enseña ese: si no, parece un error
  const names = queryWords(query).filter((w) => !isNumber(w))
  const alias =
    matchRank(client.name, names) === null
      ? client.otherNames?.split('\n').find((n) => matchRank(n, names) !== null)
      : undefined
  const others = clientPhones(client).length - 1

  return (
    <>
      <UserRound className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-semibold">
          {client.name}
          {alias && (
            <span className="text-base font-normal text-muted-foreground"> · También: {alias}</span>
          )}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {lastDeviceText(client)}
        </span>
      </span>
      <span className="shrink-0 text-right font-mono text-base">
        {/* El mismo que se va a poner al elegirlo */}
        {formatPhone(phoneFor(client, query)?.phone)}
        {others > 0 && (
          <span className="block font-sans text-sm text-muted-foreground">
            y {others} número{others === 1 ? '' : 's'} más
          </span>
        )}
      </span>
    </>
  )
}
