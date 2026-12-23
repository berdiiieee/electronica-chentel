import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api, isCancelledPin } from '@/lib/api'
import { useLiveRefresh } from '@/lib/system'
import { useConfirm } from '@/hooks/use-confirm'
import { formatDateTime, formatPhone } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import type { TrashContents } from '@/types'
import { SettingsCard } from './SettingsCard'
import { deviceLabel, joinEs } from '@/lib/notes'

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
      label: `${n.ticketNumber} · ${n.client.name} · ${joinEs(n.items.map((i) => deviceLabel(i)).filter(Boolean))}`,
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

  const [purge, setPurge] = useState<{ count: number; days: number }>({ count: 0, days: 30 })
  const [emptying, setEmptying] = useState(false)
  const [confirmDialog, confirm] = useConfirm()

  const load = useCallback(() => {
    api<TrashContents>('/trash')
      .then((t) => {
        setRows(toRows(t))
        setPurge({ count: t.purgeable, days: t.purgeAfterDays })
      })
      .catch((err) =>
        toast({
          title: 'No se pudo cargar la Papelera',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      )
  }, [])

  useEffect(load, [load])
  useLiveRefresh(['ServiceNote', 'Client', 'Product', 'Part'], load)

  async function emptyTrash(): Promise<void> {
    const ok = await confirm({
      title: `¿Borrar para siempre ${purge.count === 1 ? '1 cosa' : `${purge.count} cosas`}?`,
      description: `Solo se borra lo que lleva más de ${purge.days} días en la Papelera. Ya no se podrá recuperar. Lo más reciente se queda.`,
      confirmLabel: 'Sí, borrar para siempre',
      destructive: true
    })
    if (!ok) return
    setEmptying(true)
    try {
      const r = await api<{ total: number }>('/trash/empty', { method: 'POST' })
      toast({ title: `Se borraron ${r.total} para siempre` })
      load()
    } catch (err) {
      if (!isCancelledPin(err)) {
        toast({
          title: 'No se pudo vaciar la Papelera',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      }
    } finally {
      setEmptying(false)
    }
  }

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
      {confirmDialog}
      {rows === null && <p className="text-base text-muted-foreground">Cargando…</p>}
      {rows?.length === 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-6 text-base text-muted-foreground">
          <Trash2 className="size-5" aria-hidden /> La Papelera está vacía.
        </div>
      )}
      {rows && rows.length > 0 && (
        <ul className="max-h-[28rem] divide-y divide-border overflow-auto rounded-xl border border-border">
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
      {rows && rows.length > 0 && (
        <div className="mt-4 flex items-center gap-4 rounded-xl bg-secondary px-4 py-3">
          <p className="flex-1 text-base">
            {purge.count > 0
              ? `${purge.count === 1 ? '1 cosa lleva' : `${purge.count} cosas llevan`} más de ${purge.days} días aquí.`
              : `Nada lleva más de ${purge.days} días aquí todavía.`}
          </p>
          <Button
            variant="destructive"
            disabled={purge.count === 0 || emptying}
            onClick={() => void emptyTrash()}
          >
            <Trash2 aria-hidden /> Vaciar lo de más de {purge.days} días
          </Button>
        </div>
      )}
    </SettingsCard>
  )
}
