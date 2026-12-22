import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useLiveRefresh } from '@/lib/system'
import { cn } from '@/lib/utils'
import { SettingsCard } from './SettingsCard'

interface AuditEntry {
  id: string
  action: string
  entity: string
  summary: string
  device: string
  createdAt: string
}

const ACTION_LABELS: Record<string, string> = {
  delete: 'Mandó a la Papelera',
  restore: 'Recuperó de la Papelera',
  'trash-empty': 'Vació la Papelera',
  deliver: 'Entregó',
  notify: 'Avisó al cliente',
  status: 'Cambió el estado',
  settings: 'Cambió la configuración',
  setup: 'Configuración inicial',
  'pin-change': 'Cambió el PIN',
  'pin-recover': 'Recuperó el PIN',
  'pairing-code': 'Pidió código de enlace',
  'device-pair': 'Enlazó una PC',
  'device-unlink': 'Desenlazó una PC',
  'whatsapp-unlink': 'Desvinculó WhatsApp',
  'backup-setup': 'Activó los respaldos',
  'backup-folder': 'Cambió la carpeta de respaldos',
  'backup-password': 'Cambió la contraseña de respaldos',
  'backup-restore': 'Restauró un respaldo',
  'recovery-new': 'Hizo una etiqueta de recuperación nueva'
}

const FILTERS = [
  { value: 'all', label: 'Todo' },
  { value: 'notes', label: 'Notas' },
  { value: 'trash', label: 'Papelera' },
  { value: 'system', label: 'Sistema' }
] as const
type Filter = (typeof FILTERS)[number]['value']

function matches(entry: AuditEntry, filter: Filter): boolean {
  if (filter === 'all') return true
  if (filter === 'notes') return entry.entity === 'note'
  if (filter === 'trash') return ['delete', 'restore', 'trash-empty'].includes(entry.action)
  return ['system', 'device', 'whatsapp', 'settings', 'backup'].includes(entry.entity)
}

/** Últimas 200 acciones importantes: qué pasó, en qué PC y cuándo. */
export function HistoryCard(): ReactElement {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [filter, setFilter] = useState<Filter>('all')

  const load = useCallback(() => {
    api<AuditEntry[]>('/settings/audit?limit=200')
      .then(setEntries)
      .catch(() => setEntries([]))
  }, [])
  useEffect(load, [load])
  useLiveRefresh(['AuditLog'], load)

  const shown = entries?.filter((e) => matches(e, filter)) ?? []

  return (
    <SettingsCard title="Historial" description="Las últimas acciones importantes, de las dos PCs.">
      <div role="radiogroup" aria-label="Qué mostrar" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={cn(
              'cursor-pointer rounded-full border-2 px-4 py-1.5 text-base font-semibold transition-colors',
              filter === f.value
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-border bg-card hover:bg-accent'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {entries === null ? (
        <p className="text-base text-muted-foreground">Cargando…</p>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-5 text-base text-muted-foreground">
          No hay acciones registradas.
        </p>
      ) : (
        <div className="max-h-[28rem] overflow-auto rounded-xl border border-border">
          <table className="w-full text-left text-base">
            <thead className="sticky top-0 bg-secondary text-sm font-semibold text-muted-foreground">
              <tr>
                <th className="px-4 py-2">Fecha</th>
                <th className="px-4 py-2">PC</th>
                <th className="px-4 py-2">Qué pasó</th>
                <th className="px-4 py-2">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                    {formatDateTime(e.createdAt)}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">{e.device}</td>
                  <td className="px-4 py-2 font-semibold whitespace-nowrap">
                    {ACTION_LABELS[e.action] ?? e.action}
                  </td>
                  <td className="px-4 py-2">{e.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsCard>
  )
}
