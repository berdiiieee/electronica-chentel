import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useLiveRefresh } from '@/lib/system'
import { cn } from '@/lib/utils'
import { TableScroll } from '@/components/common/TableScroll'
import { ROW, TABLE, TD, TH, THEAD } from '@/components/common/table-styles'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { DateButton, PeriodFilterLine } from '@/components/common/PeriodPicker'
import { periodName, periodRange, rangeParams, SHORT_PRESETS, type Period } from '@/lib/period'
import { SettingsGroup, SettingsLoading } from './rows'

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
  'undo-deliver': 'Corrigió una entrega',
  undo: 'Deshizo',
  'bulk-delivered': 'Puso al corriente',
  'bulk-kept': 'Puso al corriente',
  'bulk-trash': 'Mandó a la Papelera',
  ready: 'Marcó como listo',
  update: 'Cambió datos',
  keep: 'Se quedó en el taller',
  warranty: 'Entrada por garantía',
  remind: 'Mandó un recordatorio',
  'item-remove': 'Quitó un aparato',
  'client-merge': 'Juntó dos clientes',
  'deposit-return': 'Regresó un anticipo',
  sell: 'Vendió',
  'undo-sale': 'Regresó una venta',
  'to-parts': 'Mandó a partes',
  'from-parts': 'Regresó de partes',
  notify: 'Avisó al cliente',
  status: 'Cambió el estado',
  settings: 'Cambió la configuración',
  'list-hide': 'Quitó de una lista',
  'list-show': 'Regresó a una lista',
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
  if (filter === 'trash')
    return ['delete', 'restore', 'trash-empty', 'bulk-trash'].includes(entry.action)
  return ['system', 'device', 'whatsapp', 'settings', 'backup'].includes(entry.entity)
}

/** Últimas 200 acciones importantes (o hasta 500 de una fecha): qué pasó, en qué PC y cuándo. */
export function HistoryCard(): ReactElement {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [period, setPeriod] = useState<Period | null>(null)
  const requestId = useRef(0)

  const load = useCallback(
    (asked = false) => {
      const id = ++requestId.current
      const q = new URLSearchParams({
        limit: period ? '500' : '200',
        ...(period && rangeParams(periodRange(period)))
      })
      // Solo se ve con el permiso del encargado: si se acabó, no abrir el teclado solo
      api<AuditEntry[]>(`/settings/audit?${q}`, { noPinPrompt: !asked })
        .then((list) => {
          if (id !== requestId.current) return
          setEntries(list)
          setError('')
        })
        .catch((err) => {
          if (id !== requestId.current) return
          setEntries(null)
          setError(err instanceof Error ? err.message : 'No se pudo cargar el historial')
        })
    },
    [period]
  )
  useEffect(() => load(), [load])
  useLiveRefresh(['AuditLog'], () => load())

  const shown = entries?.filter((e) => matches(e, filter)) ?? []

  return (
    <SettingsGroup description="Las últimas acciones importantes, de las dos PCs.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ChoiceChips
          label="Qué mostrar"
          options={[...FILTERS]}
          value={filter}
          onChange={(v) => setFilter(v as typeof filter)}
        />
        <DateButton
          value={period}
          onChange={setPeriod}
          presets={SHORT_PRESETS}
          active={!!period}
          label={period ? `Fecha del historial: ${periodName(period)}` : 'Fecha del historial'}
        >
          Fecha
        </DateButton>
        {period && (
          <PeriodFilterLine value={period} onChange={setPeriod} onClear={() => setPeriod(null)} />
        )}
      </div>
      {entries === null ? (
        <SettingsLoading
          error={error}
          onRetry={() => {
            setError('')
            load(true)
          }}
        />
      ) : shown.length === 0 ? (
        <p className="rounded-lg border border-border bg-card px-4 py-5 text-base text-muted-foreground">
          {period ? 'No pasó nada en esa fecha.' : 'No hay acciones registradas.'}
        </p>
      ) : (
        <TableScroll className="max-h-[60vh]" rows={shown.length}>
          <table className={TABLE} aria-label="Historial">
            <colgroup>
              <col className="w-[11rem]" />
              <col className="w-[8rem]" />
              <col className="w-[14rem]" />
              <col />
            </colgroup>
            <thead className={THEAD}>
              <tr>
                <th className={TH}>Fecha</th>
                <th className={TH}>PC</th>
                <th className={TH}>Qué pasó</th>
                <th className={TH}>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className={ROW}>
                  <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>
                    {formatDateTime(e.createdAt)}
                  </td>
                  <td className={cn(TD, 'truncate')}>{e.device}</td>
                  <td className={cn(TD, 'truncate font-semibold')}>
                    {ACTION_LABELS[e.action] ?? e.action}
                  </td>
                  <td className={TD}>{e.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </SettingsGroup>
  )
}
