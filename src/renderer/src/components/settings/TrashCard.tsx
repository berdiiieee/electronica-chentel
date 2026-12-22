import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatDateTime, formatPhone } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import type { TrashContents } from '@/types'
import { SettingsCard } from './SettingsCard'

type TrashType = 'note' | 'client' | 'product' | 'part'
interface TrashRow {
  type: TrashType
  id: string
  kind: string
  label: string
  deletedAt: string
  deletedBy: string | null
}

function toRows(t: TrashContents): TrashRow[] {
  return [
    ...t.notes.map((n) => ({
      type: 'note' as const,
      id: n.id,
      kind: 'Nota',
      label: `${n.ticketNumber} · ${n.client.name} · ${[n.deviceType, n.brand, n.model].filter(Boolean).join(' ')}`,
      deletedAt: n.deletedAt,
      deletedBy: n.deletedBy
    })),
    ...t.clients.map((c) => ({
      type: 'client' as const,
      id: c.id,
      kind: 'Cliente',
      label: `${c.name} · ${formatPhone(c.phone)}`,
      deletedAt: c.deletedAt,
      deletedBy: c.deletedBy
    })),
    ...t.products.map((p) => ({
      type: 'product' as const,
      id: p.id,
      kind: 'Producto',
      label: p.description,
      deletedAt: p.deletedAt,
      deletedBy: p.deletedBy
    })),
    ...t.parts.map((p) => ({
      type: 'part' as const,
      id: p.id,
      kind: 'Parte',
      label: `${p.name} (${p.quantity})`,
      deletedAt: p.deletedAt,
      deletedBy: p.deletedBy
    }))
  ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
}

export function TrashCard(): ReactElement {
  const [rows, setRows] = useState<TrashRow[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(() => {
    api<TrashContents>('/trash')
      .then((t) => setRows(toRows(t)))
      .catch((err) =>
        toast({
          title: 'No se pudo cargar la Papelera',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      )
  }, [])

  useEffect(load, [load])

  async function restore(row: TrashRow): Promise<void> {
    setBusyId(row.id)
    try {
      await api(`/trash/${row.type}/${row.id}/restore`, { method: 'POST' })
      toast({
        title: `${row.kind} ${row.type === 'note' || row.type === 'part' ? 'recuperada' : 'recuperado'}`,
        description: row.label
      })
      load()
    } catch (err) {
      toast({
        title: 'No se pudo recuperar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <SettingsCard
      title="Papelera"
      description="Lo que se borra viene aquí. Puedes recuperarlo cuando quieras; el folio de una nota nunca se vuelve a usar."
    >
      {rows === null && <p className="text-base text-muted-foreground">Cargando…</p>}
      {rows?.length === 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-6 text-base text-muted-foreground">
          <Trash2 className="size-5" aria-hidden /> La Papelera está vacía.
        </div>
      )}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {rows.map((row) => (
            <li key={`${row.type}-${row.id}`} className="flex items-center gap-4 px-4 py-3">
              <span className="w-20 shrink-0 rounded-md bg-muted px-2 py-1 text-center text-sm font-semibold">
                {row.kind}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold">{row.label}</p>
                <p className="text-sm text-muted-foreground">
                  Borrado el {formatDateTime(row.deletedAt)}
                  {row.deletedBy ? ` en ${row.deletedBy}` : ''}
                </p>
              </div>
              <Button variant="outline" disabled={busyId === row.id} onClick={() => restore(row)}>
                <RotateCcw aria-hidden /> Recuperar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
