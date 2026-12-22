import { useEffect, useState, useRef, type ReactElement } from 'react'
import { useConfirm } from '@/hooks/use-confirm'
import { useNavigate } from 'react-router-dom'
import { PackagePlus, Trash2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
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
import type { Part } from '@/types'
import { PART_ORIGINS, PART_STATUSES } from '@/types'

const originStyles: Record<string, string> = {
  purchased: 'bg-blue-50 text-blue-700 border-blue-200',
  from_product: 'bg-purple-50 text-purple-700 border-purple-200'
}

const statusStyles: Record<string, string> = {
  available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  out_of_stock: 'bg-red-50 text-red-700 border-red-200'
}

interface PartFormState {
  name: string
  quantity: string
  purchasePrice: string
}

const emptyForm: PartFormState = { name: '', quantity: '1', purchasePrice: '' }

export default function Partes(): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const navigate = useNavigate()
  const [parts, setParts] = useState<Part[]>([])
  const [originFilter, setOriginFilter] = useState('all')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Part | null>(null)
  const [form, setForm] = useState<PartFormState>(emptyForm)
  const [saving, setSaving] = useState(false)

  const loadTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Se recarga sola si cambian los datos (en esta PC o en la otra)
  const [liveKey, setLiveKey] = useState(0)
  const silentReload = useRef(false)
  useLiveRefresh(['Part'], () => {
    silentReload.current = true
    setLiveKey((k) => k + 1)
  })

  useEffect(() => {
    clearTimeout(loadTimer.current)
    loadTimer.current = setTimeout(() => {
      setError('')
      // Las recargas en vivo no muestran "Cargando…" (evita parpadeos)
      if (!silentReload.current) setLoading(true)
      silentReload.current = false
      const params = new URLSearchParams()
      if (originFilter !== 'all') params.set('origin', originFilter)
      api<Part[]>(`/parts${params.toString() ? `?${params.toString()}` : ''}`, { retry: 2 })
        .then(setParts)
        .catch((err) => {
          console.error('Parts load error:', err)
          setError(err instanceof Error ? err.message : 'Error al cargar las partes')
        })
        .finally(() => setLoading(false))
    }, 300)
    return () => clearTimeout(loadTimer.current)
  }, [originFilter, liveKey])

  function formatMoney(n: number | null | undefined): string {
    if (n === null || n === undefined) return '—'
    return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
  }

  function openCreate(): void {
    setEditing(null)
    setForm(emptyForm)
    setFormOpen(true)
  }

  function openEdit(part: Part): void {
    setEditing(part)
    setForm({
      name: part.name,
      quantity: String(part.quantity),
      purchasePrice: part.purchasePrice !== null ? String(part.purchasePrice) : ''
    })
    setFormOpen(true)
  }

  async function handleSave(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const payload = {
        name: form.name,
        quantity: Number(form.quantity),
        purchasePrice: form.purchasePrice ? Number(form.purchasePrice) : undefined
      }
      if (editing) {
        const updated = await api<Part>(`/parts/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        })
        setParts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
        toast({ title: 'Parte actualizada correctamente' })
      } else {
        const created = await api<Part>('/parts', {
          method: 'POST',
          body: JSON.stringify({ ...payload, origin: 'purchased' })
        })
        setParts((prev) => [created, ...prev])
        toast({ title: 'Parte creada correctamente' })
      }
      setFormOpen(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al guardar la parte'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
    setSaving(false)
  }

  async function handleToggleStock(part: Part): Promise<void> {
    const nextStatus = part.status === 'available' ? 'out_of_stock' : 'available'
    try {
      const updated = await api<Part>(`/parts/${part.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: nextStatus,
          quantity: nextStatus === 'out_of_stock' ? 0 : part.quantity
        })
      })
      setParts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      toast({
        title: nextStatus === 'out_of_stock' ? 'Parte marcada como agotada' : 'Parte disponible'
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al actualizar la parte'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
  }

  async function handleDelete(part: Part): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar "${part.name}" a la Papelera?`,
      description: 'Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    try {
      await api(`/parts/${part.id}`, { method: 'DELETE' })
      setParts((prev) => prev.filter((p) => p.id !== part.id))
      toast({ title: 'Parte enviada a la Papelera' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar la parte'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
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
        <Select value={originFilter} onValueChange={setOriginFilter}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Todos los orígenes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los orígenes</SelectItem>
            {PART_ORIGINS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto">
          <Button onClick={openCreate} className="text-sm">
            <PackagePlus className="h-4 w-4" />
            Nueva Parte
          </Button>
        </div>
      </div>

      <div className="min-w-0 overflow-auto rounded-xl border border-border bg-card">
        <table className="min-w-[1000px]">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Nombre
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Cantidad
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Origen
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Producto de origen
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Motivo
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Partes tomadas
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Precio compra
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Estado
              </th>
              <th className="px-5 py-3.5 text-right text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {parts.map((p, i) => (
              <tr
                key={p.id}
                className={`border-b border-border transition-colors hover:bg-accent/30 ${
                  i === parts.length - 1 ? 'border-b-0' : ''
                }`}
                onDoubleClick={() => openEdit(p)}
              >
                <td className="px-5 py-3.5 text-sm font-medium text-foreground">{p.name}</td>
                <td className="px-5 py-3.5 text-sm text-foreground">{p.quantity}</td>
                <td className="px-5 py-3.5">
                  <span
                    className={`inline-flex w-fit shrink-0 items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
                      originStyles[p.origin] ?? ''
                    }`}
                  >
                    {PART_ORIGINS.find((o) => o.value === p.origin)?.label ?? p.origin}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-sm text-muted-foreground">
                  {p.sourceProduct ? (
                    <button
                      type="button"
                      className="text-primary underline-offset-4 hover:underline"
                      onClick={() => navigate('/products')}
                    >
                      {p.sourceProduct.description}
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-5 py-3.5 text-sm text-foreground">{p.reason || '—'}</td>
                <td className="px-5 py-3.5 text-sm text-foreground">{p.takenNote || '—'}</td>
                <td className="px-5 py-3.5 text-sm text-foreground">
                  {formatMoney(p.purchasePrice)}
                </td>
                <td className="px-5 py-3.5">
                  <span
                    className={`inline-flex w-fit shrink-0 items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
                      statusStyles[p.status] ?? ''
                    }`}
                  >
                    {PART_STATUSES.find((s) => s.value === p.status)?.label ?? p.status}
                  </span>
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs"
                      onClick={() => handleToggleStock(p)}
                    >
                      {p.status === 'available' ? 'Agotar' : 'Disponible'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs"
                      onClick={() => openEdit(p)}
                    >
                      Editar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs text-red-600 hover:text-red-700"
                      onClick={() => handleDelete(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {loading ? (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-sm text-muted-foreground">
                  Cargando...
                </td>
              </tr>
            ) : parts.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-sm text-muted-foreground">
                  No hay partes registradas
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar parte' : 'Nueva parte'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="flex flex-col gap-4">
            {editing && editing.origin === 'from_product' && (
              <p className="text-xs rounded-lg border border-border bg-muted/30 px-3 py-2 text-muted-foreground">
                Esta parte proviene de un producto desguazado. Solo puedes editar su cantidad y
                estado.
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Nombre *</label>
              <Input
                required
                disabled={!!editing && editing.origin === 'from_product'}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Disco duro 500GB"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Cantidad *</label>
                <Input
                  required
                  type="number"
                  min="1"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  placeholder="1"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Precio compra (opcional)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={!!editing && editing.origin === 'from_product'}
                  value={form.purchasePrice}
                  onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                  placeholder="15"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Guardando...' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
