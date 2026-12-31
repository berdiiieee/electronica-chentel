import { useCallback, useEffect, useState, type ReactElement } from 'react'
import {
  ClipboardList,
  MonitorSmartphone,
  Package,
  PackagePlus,
  RotateCcw,
  Trash2,
  Users,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api, isCancelledPin } from '@/lib/api'
import { useLiveRefresh } from '@/lib/system'
import { useConfirm } from '@/hooks/use-confirm'
import { formatDateTime, formatPhone } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import type { TrashContents } from '@/types'
import { SettingsGroup, SettingsLoading, SettingsRow } from './rows'
import { deviceLabel, joinEs } from '@/lib/notes'

type TrashType = 'note' | 'client' | 'product' | 'part' | 'item'
interface TrashRow {
  type: TrashType
  id: string
  kind: string
  label: string
  deletedAt: string
  deletedBy: string | null
}

const ICONS: Record<TrashType, LucideIcon> = {
  note: ClipboardList,
  client: Users,
  product: PackagePlus,
  part: Package,
  item: MonitorSmartphone
}

function toRows(t: TrashContents): TrashRow[] {
  return [
    ...t.notes.map((n) => ({
      type: 'note' as const,
      id: n.id,
      kind: 'Nota',
      label: `${n.ticketNumber} · ${n.clientName ?? n.client.name} · ${joinEs(n.items.map((i) => deviceLabel(i)).filter(Boolean))}`,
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
    ...t.items.map((i) => ({
      type: 'item' as const,
      id: i.id,
      kind: 'Aparato',
      label: `${i.code} · ${i.clientName} · ${deviceLabel(i.item)}`,
      deletedAt: i.deletedAt,
      deletedBy: i.deletedBy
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
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const [purge, setPurge] = useState<{ count: number; days: number }>({ count: 0, days: 30 })
  const [emptying, setEmptying] = useState(false)
  const [confirmDialog, confirm] = useConfirm()

  const load = useCallback(() => {
    api<TrashContents>('/trash')
      .then((t) => {
        setRows(toRows(t))
        setPurge({ count: t.purgeable, days: t.purgeAfterDays })
        setError('')
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'No se pudo cargar la Papelera')
      )
  }, [])
  const retry = (): void => {
    setError('')
    load()
  }

  useEffect(load, [load])
  useLiveRefresh(['ServiceNote', 'Client', 'Product', 'Part', 'RemovedItem'], load)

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

  if (rows === null) return <SettingsLoading error={error} onRetry={retry} />
  if (rows.length === 0)
    return (
      <SettingsGroup>
        <SettingsRow
          icon={Trash2}
          title="La Papelera está vacía"
          description="Lo que se borra viene aquí, y se puede recuperar cuando quieras."
        />
      </SettingsGroup>
    )

  return (
    <SettingsGroup description="Lo que se borra viene aquí. Puedes recuperarlo cuando quieras; el folio de una nota nunca se vuelve a usar.">
      {confirmDialog}
      <SettingsRow
        icon={Trash2}
        title={`${rows.length} ${rows.length === 1 ? 'cosa' : 'cosas'} en la Papelera`}
        description={
          purge.count > 0
            ? `${purge.count === 1 ? '1 cosa lleva' : `${purge.count} cosas llevan`} más de ${purge.days} días aquí.`
            : `Nada lleva más de ${purge.days} días aquí todavía.`
        }
      >
        <Button
          variant="destructive"
          disabled={purge.count === 0 || emptying}
          onClick={() => void emptyTrash()}
        >
          <Trash2 aria-hidden />
          {emptying ? 'Borrando…' : `Vaciar lo de más de ${purge.days} días`}
        </Button>
      </SettingsRow>
      <h2 className="mt-4 mb-1 text-base font-semibold">Se puede recuperar</h2>
      {rows.map((row) => (
        <SettingsRow
          key={`${row.type}-${row.id}`}
          icon={ICONS[row.type]}
          title={row.label}
          description={`${row.kind} · Borrado el ${formatDateTime(row.deletedAt)}${row.deletedBy ? ` en ${row.deletedBy}` : ''}`}
        >
          <Button variant="outline" disabled={busyId === row.id} onClick={() => void restore(row)}>
            <RotateCcw aria-hidden /> {busyId === row.id ? 'Recuperando…' : 'Recuperar'}
          </Button>
        </SettingsRow>
      ))}
    </SettingsGroup>
  )
}
