import type { KeyboardEvent, ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatDate, formatPhone } from '@/lib/format'
import { deviceLabel } from '@/lib/notes'
import type { Client } from '@/types'

export interface ClientRow extends Client {
  noteCount: number
  /** Notas que siguen en el taller (en reparación o listas) */
  inShop: number
  lastVisit: string | null
  /** Primer aparato de su nota más reciente */
  lastItem: { deviceType: string | null; brand: string | null; model: string | null } | null
}

/** Tabla de clientes: cada renglón abre la ficha (clic o Enter). */
export function ClientsTable({ clients }: Readonly<{ clients: ClientRow[] }>): ReactElement {
  const navigate = useNavigate()
  const th = 'px-3 py-2.5 text-left text-sm font-bold whitespace-nowrap text-muted-foreground'

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <table className="w-full table-fixed border-collapse text-base" aria-label="Clientes">
        <colgroup>
          <col />
          <col className="w-[10rem]" />
          <col className="w-[14rem]" />
          <col className="w-[22%]" />
          <col className="w-[8rem]" />
          <col className="w-[5.5rem]" />
          <col className="w-[8.5rem]" />
        </colgroup>
        <thead className="sticky top-0 z-10 border-b border-border bg-secondary">
          <tr>
            <th className={th}>Nombre</th>
            <th className={th}>Teléfono</th>
            <th className={th}>Otros números</th>
            <th className={th}>Último equipo</th>
            <th className={th} title="Equipos que siguen en el taller (en reparación o listos)">
              En taller
            </th>
            <th className={`${th} text-right`}>Notas</th>
            <th className={th}>Última visita</th>
          </tr>
        </thead>
        <tbody>
          {clients.map((c) => (
            <ClientTableRow key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ClientTableRow({
  client: c,
  onOpen
}: Readonly<{ client: ClientRow; onOpen: () => void }>): ReactElement {
  const td = 'px-3 py-2 align-middle'
  const others = (c.phones ?? []).map((p) => formatPhone(p.phone)).join(', ')
  const otherNames = c.otherNames ? c.otherNames.split('\n').join(', ') : ''
  const lastDevice = c.lastItem ? deviceLabel(c.lastItem) : ''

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
      className="cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
    >
      <td className={td}>
        <span className="block truncate font-semibold" title={c.name}>
          {c.name}
        </span>
        {otherNames && (
          <span
            className="block truncate text-sm text-muted-foreground"
            title={`También aparecía como: ${otherNames}`}
          >
            También: {otherNames}
          </span>
        )}
      </td>
      <td className={`${td} font-mono whitespace-nowrap`}>
        {formatPhone(c.phone)}
        {c.phoneCountry === 'us' && (
          <span className="ml-1 font-sans text-sm text-muted-foreground">(EE. UU.)</span>
        )}
      </td>
      <td className={`${td} truncate font-mono text-muted-foreground`} title={others}>
        {others || '—'}
      </td>
      <td className={`${td} truncate`} title={lastDevice}>
        {lastDevice || <span className="text-muted-foreground">—</span>}
      </td>
      <td className={td}>
        {c.inShop > 0 ? (
          <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-sm font-bold text-white">
            {c.inShop} {c.inShop === 1 ? 'equipo' : 'equipos'}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className={`${td} text-right`}>
        {c.noteCount === 0 ? <span className="text-muted-foreground">—</span> : c.noteCount}
      </td>
      <td className={`${td} whitespace-nowrap text-muted-foreground`}>
        {c.lastVisit ? formatDate(c.lastVisit) : '—'}
      </td>
    </tr>
  )
}
