import { useEffect, useState, useRef, useCallback, type ReactElement } from 'react'
import { useConfirm } from '@/hooks/use-confirm'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronUp, ChevronDown, BadgeAlert, BadgeCheck } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useLiveRefresh } from '@/lib/system'
import { api } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import type { ServiceNote, DeviceTypeResponse } from '@/types'
import { NOTE_STATUSES } from '@/types'

const statusStyles: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200'
}

type SortField = 'ticketNumber' | 'clientName' | 'deviceType' | 'brand' | 'status' | 'date'

export default function Notes(): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const navigate = useNavigate()
  const [notes, setNotes] = useState<ServiceNote[]>([])
  const [deviceTypes, setDeviceTypes] = useState<DeviceTypeResponse[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [deviceFilter, setDeviceFilter] = useState('all')
  const [sortBy, setSortBy] = useState<SortField>('date')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [error, setError] = useState('')
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    note: ServiceNote
  } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [loading, setLoading] = useState(true)
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Se recarga sola si cambian los datos (en esta PC o en la otra)
  const [liveKey, setLiveKey] = useState(0)
  const silentReload = useRef(false)
  useLiveRefresh(['ServiceNote', 'Client'], () => {
    silentReload.current = true
    setLiveKey((k) => k + 1)
  })

  // Close context menu on click outside
  useEffect((): (() => void) => {
    if (!contextMenu) return () => undefined
    const close = (): void => setContextMenu(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [contextMenu])

  async function handleDelete(note: ServiceNote): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar la nota ${note.ticketNumber} a la Papelera?`,
      description: 'Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    setDeleting(true)
    try {
      await api(`/service-notes/${note.id}`, { method: 'DELETE' })
      setNotes((prev) => prev.filter((n) => n.id !== note.id))
      setContextMenu(null)
      toast({ title: 'Nota enviada a la Papelera' })
    } catch {
      setError('Error al eliminar la nota')
    }
    setDeleting(false)
  }

  const handleSort = useCallback(
    (field: SortField): void => {
      if (sortBy === field) {
        setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
      } else {
        setSortBy(field)
        setSortOrder('asc')
      }
    },
    [sortBy]
  )

  useEffect(() => {
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      setError('')
      // Las recargas en vivo no muestran "Cargando…" (evita parpadeos)
      if (!silentReload.current) setLoading(true)
      silentReload.current = false
      const params = new URLSearchParams()
      if (search) params.set('q', search)
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (deviceFilter !== 'all') params.set('deviceType', deviceFilter)
      params.set('sortBy', sortBy)
      params.set('sortOrder', sortOrder)
      api<ServiceNote[]>(`/service-notes?${params.toString()}`, { retry: 2 })
        .then(setNotes)
        .catch((err) => {
          console.error('Notes load error:', err)
          setError(err instanceof Error ? err.message : 'Error al cargar las notas')
        })
        .finally(() => setLoading(false))
    }, 300)
    return () => clearTimeout(searchTimer.current)
  }, [search, statusFilter, deviceFilter, sortBy, sortOrder, liveKey])

  useEffect(() => {
    api<DeviceTypeResponse[]>('/device-types', { retry: 2 })
      .then(setDeviceTypes)
      .catch(() =>
        toast({
          title: 'Error',
          description: 'No se pudieron cargar los tipos de aparato',
          variant: 'destructive'
        })
      )
  }, [])

  function formatDate(d: string): string {
    return new Date(d).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  function formatDateTime(d: string): string {
    return new Date(d).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-5 px-6 pt-6 pb-16">
      {confirmDialog}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Input
            placeholder="Buscar nota (cliente, equipo)..."
            className="w-72 pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <svg
            className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Todos los estados" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            {NOTE_STATUSES.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={deviceFilter} onValueChange={setDeviceFilter}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Todos los tipos" />
          </SelectTrigger>
          <SelectContent position="popper" className="max-h-[180px]">
            <SelectItem value="all">Todos los tipos</SelectItem>
            {deviceTypes.map((t) => (
              <SelectItem key={t.name} value={t.name}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="text-sm" asChild>
          <Link to="/notes/new">Nueva Nota</Link>
        </Button>
      </div>

      <div className="min-w-0 overflow-auto rounded-xl border border-border bg-card">
        <table className="min-w-[1450px]" style={{ tableLayout: 'fixed' }}>
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th
                className="cursor-pointer select-none px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                style={{ width: '8%' }}
                onClick={() => handleSort('ticketNumber')}
              >
                <span className="inline-flex items-center gap-1">
                  Ticket
                  {sortBy === 'ticketNumber' &&
                    (sortOrder === 'asc' ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    ))}
                </span>
              </th>
              <th
                className="cursor-pointer select-none px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                style={{ width: '12%' }}
                onClick={() => handleSort('clientName')}
              >
                <span className="inline-flex items-center gap-1">
                  Nombre
                  {sortBy === 'clientName' &&
                    (sortOrder === 'asc' ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    ))}
                </span>
              </th>
              <th
                className="px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
                style={{ width: '9%' }}
              >
                Teléfono
              </th>
              <th
                className="cursor-pointer select-none px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                style={{ width: '9%' }}
                onClick={() => handleSort('deviceType')}
              >
                <span className="inline-flex items-center gap-1">
                  Aparato
                  {sortBy === 'deviceType' &&
                    (sortOrder === 'asc' ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    ))}
                </span>
              </th>
              <th
                className="cursor-pointer select-none px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                style={{ width: '10%' }}
                onClick={() => handleSort('brand')}
              >
                <span className="inline-flex items-center gap-1">
                  Marca
                  {sortBy === 'brand' &&
                    (sortOrder === 'asc' ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    ))}
                </span>
              </th>
              <th
                className="px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
                style={{ width: '11%' }}
              >
                Defecto
              </th>
              <th
                className="cursor-pointer select-none px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                style={{ width: '9%' }}
                onClick={() => handleSort('status')}
              >
                <span className="inline-flex items-center gap-1">
                  Estado
                  {sortBy === 'status' &&
                    (sortOrder === 'asc' ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    ))}
                </span>
              </th>
              <th
                className="px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
                style={{ width: '10%' }}
              >
                Notas
              </th>
              <th
                className="px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
                style={{ width: '6%' }}
              >
                Avisado
              </th>
              <th
                className="cursor-pointer select-none px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                style={{ width: '5%' }}
                onClick={() => handleSort('date')}
              >
                <span className="inline-flex items-center gap-1">
                  Entrada
                  {sortBy === 'date' &&
                    (sortOrder === 'asc' ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    ))}
                </span>
              </th>
              <th
                className="px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
                style={{ width: '5%' }}
              >
                Salida
              </th>
              <th
                className="px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
                style={{ width: '8%' }}
              >
                Costo
              </th>
            </tr>
          </thead>
          <tbody>
            {notes.map((n, i) => (
              <tr
                key={n.id}
                className={`cursor-pointer border-b border-border transition-colors hover:bg-accent/30 ${
                  i === notes.length - 1 ? 'border-b-0' : ''
                }`}
                onClick={() => navigate(`/notes/${n.id}`)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  const x = Math.min(e.clientX, window.innerWidth - 180)
                  const y = Math.min(e.clientY, window.innerHeight - 80)
                  setContextMenu({ x, y, note: n })
                }}
              >
                <td className="px-4 py-1.5">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted-foreground">
                      {n.ticketNumber}
                    </span>
                    {n.rework && (
                      <span
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-700"
                        title={
                          n.warranty?.isActive
                            ? `Trabajo registrado como garantía — garantía activa hasta ${formatDate(n.warranty.endDate)}`
                            : n.warranty
                              ? `Trabajo registrado como garantía — garantía expirada el ${formatDate(n.warranty.endDate)}`
                              : 'Trabajo registrado como garantía'
                        }
                      >
                        {n.warranty?.isActive || !n.warranty ? (
                          <BadgeCheck className="h-4 w-4 text-emerald-700" />
                        ) : (
                          <BadgeAlert className="h-4 w-4 text-amber-700" />
                        )}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-1.5 text-sm font-medium text-foreground">
                  {n.client?.name ?? '—'}
                </td>
                <td className="px-4 py-1.5 text-sm text-muted-foreground">
                  {n.client?.phone ?? '—'}
                </td>
                <td className="px-4 py-1.5 text-sm text-muted-foreground">{n.deviceType ?? '—'}</td>
                <td className="px-4 py-1.5 text-sm text-foreground">
                  {n.brand}
                  {n.model ? <span className="text-muted-foreground"> {n.model}</span> : ''}
                </td>
                <td
                  className="px-4 py-1.5 text-sm text-muted-foreground truncate max-w-0"
                  title={n.defect}
                >
                  {n.defect ?? '—'}
                </td>
                <td className="px-4 py-1.5">
                  <Badge
                    variant="outline"
                    className={`text-xs font-medium ${statusStyles[n.status] ?? ''}`}
                  >
                    {NOTE_STATUSES.find((s) => s.value === n.status)?.label ?? n.status}
                  </Badge>
                </td>
                <td
                  className="px-4 py-1.5 text-sm text-muted-foreground max-w-0 truncate"
                  title={n.notes ?? ''}
                >
                  {n.notes ?? '—'}
                </td>
                <td className="px-4 py-1.5">
                  {n.notifiedAt ? (
                    <Badge
                      variant="outline"
                      className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs font-medium"
                    >
                      ✔ Sí
                    </Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-1.5 text-xs text-muted-foreground">{formatDate(n.date)}</td>
                <td className="px-4 py-1.5 text-xs text-muted-foreground">
                  {n.status === 'delivered' ? formatDateTime(n.deliveredAt ?? n.updatedAt) : '—'}
                </td>
                <td className="px-4 py-1.5 text-sm text-muted-foreground">
                  {n.finalCost != null ? `$${Number(n.finalCost).toFixed(2)}` : '—'}
                </td>
              </tr>
            ))}
            {loading ? (
              <tr>
                <td colSpan={12} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Cargando...
                </td>
              </tr>
            ) : notes.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  No hay notas registradas
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {contextMenu && (
        <div
          className="fixed z-50 min-w-40 rounded-lg border border-border bg-card py-1 shadow-xl"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            type="button"
            className="flex w-full items-center px-3 py-2 text-left text-sm text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
            disabled={deleting}
            onClick={() => handleDelete(contextMenu.note)}
          >
            {deleting ? 'Eliminando...' : 'Eliminar nota'}
          </button>
        </div>
      )}
    </div>
  )
}
