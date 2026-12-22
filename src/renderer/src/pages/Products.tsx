import { useEffect, useState, useRef, type ReactElement } from 'react'
import { useConfirm } from '@/hooks/use-confirm'
import { PackagePlus, Trash2, Check, Wrench } from 'lucide-react'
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
import type { Product } from '@/types'
import { PRODUCT_STATUSES } from '@/types'

const statusStyles: Record<string, string> = {
  in_progress: 'bg-amber-50 text-amber-700 border-amber-200',
  for_sale: 'bg-blue-50 text-blue-700 border-blue-200',
  sold: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  scrapped: 'bg-red-50 text-red-700 border-red-200'
}

interface ProductFormState {
  description: string
  detailsOnPurchase: string
  workDone: string
  purchasePrice: string
  totalPrice: string
  expectedPrice: string
  minPrice: string
  quantity: string
  partsCost: string
  notes: string
  status: string
}

const emptyForm: ProductFormState = {
  description: '',
  detailsOnPurchase: '',
  workDone: '',
  purchasePrice: '',
  totalPrice: '',
  expectedPrice: '',
  minPrice: '',
  quantity: '1',
  partsCost: '',
  notes: '',
  status: 'in_progress'
}

export default function Products(): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState<ProductFormState>(emptyForm)
  const [saving, setSaving] = useState(false)

  const [scrapping, setScrapping] = useState(false)

  const [partsOpen, setPartsOpen] = useState(false)
  const [partsTarget, setPartsTarget] = useState<Product | null>(null)
  const [partsUnits, setPartsUnits] = useState('1')
  const [partsReason, setPartsReason] = useState('')
  const [partsTaken, setPartsTaken] = useState('')

  const [repairMode, setRepairMode] = useState(false)

  const [sellOpen, setSellOpen] = useState(false)
  const [sellTarget, setSellTarget] = useState<Product | null>(null)
  const [sellPrice, setSellPrice] = useState('')
  const [sellQuantity, setSellQuantity] = useState('1')
  const [selling, setSelling] = useState(false)
  // Se recarga sola si cambian los datos (en esta PC o en la otra)
  const [liveKey, setLiveKey] = useState(0)
  const silentReload = useRef(false)
  useLiveRefresh(['Product', 'ProductSale'], () => {
    silentReload.current = true
    setLiveKey((k) => k + 1)
  })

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
      api<Product[]>(`/products?${params.toString()}`, { retry: 2 })
        .then(setProducts)
        .catch((err) => {
          console.error('Products load error:', err)
          setError(err instanceof Error ? err.message : 'Error al cargar los productos')
        })
        .finally(() => setLoading(false))
    }, 300)
    return () => clearTimeout(searchTimer.current)
  }, [search, statusFilter, liveKey])

  function formatMoney(n: number | null | undefined): string {
    if (n === null || n === undefined) return '—'
    return n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
  }

  function formatMoneySigned(n: number): string {
    const abs = Math.abs(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
    return `${n < 0 ? '-' : '+'}${abs}`
  }

  function formatDate(d: string): string {
    return new Date(d).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  function repairNotes(p: Product): string {
    return (p.notes ?? '')
      .split('\n')
      .filter((line) => !/^A partes:/.test(line.trim()))
      .join('\n')
      .trim()
  }

  function openCreate(): void {
    setEditing(null)
    setRepairMode(false)
    setForm(emptyForm)
    setFormOpen(true)
  }

  function openEdit(product: Product): void {
    setRepairMode(false)
    setEditing(product)
    setForm({
      description: product.description,
      detailsOnPurchase: product.detailsOnPurchase ?? '',
      workDone: product.workDone ?? '',
      purchasePrice: String(product.purchasePrice ?? ''),
      totalPrice: '',
      expectedPrice: String(product.expectedPrice ?? ''),
      minPrice: String(product.minPrice ?? ''),
      quantity: String(product.quantity),
      partsCost: String(product.partsCost ?? ''),
      notes: product.notes ?? '',
      status: 'in_progress'
    })
    setFormOpen(true)
  }

  function openRepair(product: Product): void {
    setRepairMode(true)
    setEditing(product)
    setForm({
      description: product.description,
      detailsOnPurchase: product.detailsOnPurchase ?? '',
      workDone: product.workDone ?? '',
      purchasePrice: String(product.purchasePrice ?? ''),
      totalPrice: '',
      expectedPrice: String(product.expectedPrice ?? ''),
      minPrice: String(product.minPrice ?? ''),
      quantity: String(product.quantity),
      partsCost: String(product.partsCost ?? ''),
      notes: product.notes ?? '',
      status: 'for_sale'
    })
    setFormOpen(true)
  }

  async function handleSave(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const baseQty = Math.max(1, Number(form.quantity) || 1)
      const qty = editing && repairMode && (editing.partsQuantity ?? 0) > 0 ? baseQty + 1 : baseQty
      if (editing) {
        const payload = {
          description: form.description,
          detailsOnPurchase: form.detailsOnPurchase || undefined,
          workDone: form.workDone || undefined,
          purchasePrice: Number(form.purchasePrice),
          expectedPrice: form.expectedPrice ? Number(form.expectedPrice) : undefined,
          minPrice: form.minPrice ? Number(form.minPrice) : undefined,
          quantity: qty,
          partsCost: form.partsCost !== '' ? Number(form.partsCost) : undefined,
          notes: form.notes || undefined,
          status: form.status
        }
        const updated = await api<Product>(`/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        })
        setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
        toast({ title: 'Producto actualizado correctamente' })
      } else if (form.totalPrice !== '' && qty > 1) {
        const payload = {
          description: form.description,
          detailsOnPurchase: form.detailsOnPurchase || undefined,
          workDone: form.workDone || undefined,
          quantity: qty,
          totalPrice: Number(form.totalPrice),
          expectedPrice: form.expectedPrice ? Number(form.expectedPrice) : undefined,
          minPrice: form.minPrice ? Number(form.minPrice) : undefined
        }
        const created = await api<Product>('/products', {
          method: 'POST',
          body: JSON.stringify(payload)
        })
        setProducts((prev) => [created, ...prev])
        toast({
          title: `Producto creado (${qty} uds)`,
          description: `Costo unitario: ${formatMoney(Number(form.totalPrice) / qty)}`
        })
      } else {
        const payload = {
          description: form.description,
          detailsOnPurchase: form.detailsOnPurchase || undefined,
          workDone: form.workDone || undefined,
          purchasePrice: Number(form.purchasePrice),
          expectedPrice: form.expectedPrice ? Number(form.expectedPrice) : undefined,
          minPrice: form.minPrice ? Number(form.minPrice) : undefined,
          quantity: qty,
          status: form.status
        }
        const created = await api<Product>('/products', {
          method: 'POST',
          body: JSON.stringify(payload)
        })
        setProducts((prev) => [created, ...prev])
        toast({ title: 'Producto creado correctamente' })
      }
      setFormOpen(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al guardar el producto'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
    setSaving(false)
  }

  async function handleSell(product: Product): Promise<void> {
    setSellTarget(product)
    setSellQuantity('1')
    setSellPrice(product.expectedPrice != null ? String(product.expectedPrice) : '')
    setSellOpen(true)
  }

  async function confirmSell(): Promise<void> {
    if (!sellTarget) return
    const qty = Number(sellQuantity)
    const price = Number(sellPrice)
    if (
      sellQuantity.trim() === '' ||
      !Number.isInteger(qty) ||
      qty <= 0 ||
      qty > sellTarget.quantity
    ) {
      toast({
        title: 'Error',
        description: `Ingresa una cantidad válida (1 a ${sellTarget.quantity})`,
        variant: 'destructive'
      })
      return
    }
    if (sellPrice.trim() === '' || Number.isNaN(price) || price <= 0) {
      toast({
        title: 'Error',
        description: 'Ingresa un precio de venta válido',
        variant: 'destructive'
      })
      return
    }
    if (sellTarget.minPrice != null && price < sellTarget.minPrice) {
      const ok = await confirm({
        title: '¿Vender a menos del precio mínimo?',
        description: `El mínimo es ${formatMoney(sellTarget.minPrice)}.`,
        confirmLabel: 'Sí, vender'
      })
      if (!ok) return
    }
    setSelling(true)
    try {
      const updated = await api<Product>(`/products/${sellTarget.id}/sell`, {
        method: 'POST',
        body: JSON.stringify({ quantity: qty, unitPrice: price })
      })
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      toast({
        title: `Vendidas ${qty} unidad(es)`,
        description: `Ingreso: ${formatMoney(qty * price)}`
      })
      setSellOpen(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al marcar como vendido'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
    setSelling(false)
  }

  async function handleDelete(product: Product): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar "${product.description}" a la Papelera?`,
      description:
        'Sus partes se quedan en el inventario. Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    try {
      await api(`/products/${product.id}`, { method: 'DELETE' })
      setProducts((prev) => prev.filter((p) => p.id !== product.id))
      toast({ title: 'Producto enviado a la Papelera' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar el producto'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
  }

  function openParts(product: Product): void {
    setPartsTarget(product)
    setPartsUnits('1')
    setPartsReason('')
    setPartsTaken('')
    setPartsOpen(true)
  }

  async function confirmParts(): Promise<void> {
    if (!partsTarget) return
    const units = Number(partsUnits)
    if (
      partsUnits.trim() === '' ||
      !Number.isInteger(units) ||
      units <= 0 ||
      units > partsTarget.quantity
    ) {
      toast({
        title: 'Error',
        description: `Ingresa una cantidad válida (1 a ${partsTarget.quantity})`,
        variant: 'destructive'
      })
      return
    }
    setScrapping(true)
    try {
      const result = await api<{ product: Product }>(`/products/${partsTarget.id}/to-parts`, {
        method: 'POST',
        body: JSON.stringify({
          units,
          reason: partsReason.trim() || undefined,
          takenNote: partsTaken.trim() || undefined
        })
      })
      setProducts((prev) => prev.map((p) => (p.id === result.product.id ? result.product : p)))
      toast({
        title: `${units} unidad(es) enviada(s) a partes`,
        description: partsReason.trim() || 'Sin motivo'
      })
      setPartsOpen(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al enviar a partes'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
    setScrapping(false)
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
            placeholder="Buscar producto..."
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
            {PRODUCT_STATUSES.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto">
          <Button onClick={openCreate} className="text-sm">
            <PackagePlus className="h-4 w-4" />
            Nuevo Producto
          </Button>
        </div>
      </div>

      <div className="min-w-0 overflow-auto rounded-xl border border-border bg-card">
        <table className="min-w-[1450px]">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Descripción
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Trabajo realizado
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Cantidad
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Costo unitario
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Costo total
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Precio venta
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Precio mín. venta
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Ganancia
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Estado
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Fecha
              </th>
              <th className="px-5 py-3.5 text-right text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map((p, i) => {
              const costTotal = p.purchasePrice * p.originalQuantity + p.partsCost
              const soldUnits = (p.sales ?? []).reduce((acc, s) => acc + s.quantity, 0)
              const revenueSold = (p.sales ?? []).reduce(
                (acc, s) => acc + s.unitPrice * s.quantity,
                0
              )
              const profit =
                revenueSold -
                soldUnits * p.purchasePrice -
                p.partsQuantity * p.purchasePrice -
                p.partsCost
              const hasSales = (p.sales ?? []).length > 0
              const sentToParts = p.partsQuantity > 0
              const showProfit = hasSales || sentToParts
              const canSellOrScrap = p.status === 'in_progress' || p.status === 'for_sale'
              const inParts = p.status === 'scrapped'
              return (
                <tr
                  key={p.id}
                  className={`border-b border-border transition-colors hover:bg-accent/30 ${
                    i === products.length - 1 ? 'border-b-0' : ''
                  }`}
                  onDoubleClick={() => openEdit(p)}
                >
                  <td className="px-5 py-3.5 text-sm font-medium text-foreground">
                    {p.description}
                    {p.detailsOnPurchase ? (
                      <span className="block text-xs font-normal text-muted-foreground">
                        {p.detailsOnPurchase}
                      </span>
                    ) : null}
                  </td>
                  <td className="max-w-[220px] px-5 py-3.5 text-sm text-muted-foreground">
                    {p.workDone || repairNotes(p) ? (
                      <span className="line-clamp-3 whitespace-pre-line">
                        {p.workDone}
                        {p.workDone && repairNotes(p) ? '\n' : ''}
                        {repairNotes(p)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/50">—</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-sm text-foreground">
                    <span className="font-medium">{p.quantity}</span>
                    <span className="text-muted-foreground"> / {p.originalQuantity}</span>
                    {p.partsQuantity > 0 ? (
                      <span className="block text-xs text-red-600">
                        {p.partsQuantity} en partes
                      </span>
                    ) : null}
                    {soldUnits > 0 ? (
                      <span className="block text-xs text-emerald-600">{soldUnits} vendidos</span>
                    ) : null}
                  </td>
                  <td className="px-5 py-3.5 text-sm text-foreground">
                    {formatMoney(p.purchasePrice)}
                  </td>
                  <td className="px-5 py-3.5 text-sm text-foreground">
                    {formatMoney(costTotal)}
                    {p.partsCost > 0 ? (
                      <span className="block text-xs text-muted-foreground">
                        +{formatMoney(p.partsCost)} refacciones
                      </span>
                    ) : null}
                  </td>
                  <td className="px-5 py-3.5 text-sm text-foreground">
                    {formatMoney(p.expectedPrice)}
                  </td>
                  <td className="px-5 py-3.5 text-sm text-foreground">{formatMoney(p.minPrice)}</td>
                  <td className="px-5 py-3.5 text-sm font-medium">
                    {showProfit ? (
                      <span className={profit >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                        {formatMoneySigned(profit)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/50">—</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex w-fit shrink-0 items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
                        statusStyles[p.status] ?? ''
                      }`}
                    >
                      {PRODUCT_STATUSES.find((s) => s.value === p.status)?.label ?? p.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-sm text-muted-foreground">
                    {formatDate(p.createdAt)}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {p.status !== 'sold' && p.status !== 'scrapped' && p.quantity > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-xs"
                          onClick={() => handleSell(p)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Vender
                        </Button>
                      )}
                      {canSellOrScrap && p.quantity > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-xs text-red-600 hover:text-red-700"
                          onClick={() => openParts(p)}
                        >
                          Partes
                        </Button>
                      )}
                      {inParts && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-xs text-emerald-600 hover:text-emerald-700"
                          onClick={() => openRepair(p)}
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          Reparar
                        </Button>
                      )}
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
              )
            })}
            {loading ? (
              <tr>
                <td colSpan={11} className="px-5 py-12 text-center text-sm text-muted-foreground">
                  Cargando...
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-5 py-12 text-center text-sm text-muted-foreground">
                  No hay productos registrados
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {repairMode ? 'Reparar producto' : editing ? 'Editar producto' : 'Nuevo producto'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="flex flex-col gap-4">
            {repairMode && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                Modo reparación: solo trabajo realizado, costo en refacciones, notas y estado. Al
                guardar,{' '}
                {editing?.partsQuantity && editing.partsQuantity > 0
                  ? '1 unidad regresa'
                  : 'se mantiene'}{' '}
                el stock desde partes.
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Descripción *</label>
              <Input
                required
                disabled={repairMode}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Laptop HP Pavilion i5, 8GB"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Detalles al comprarlo (opcional)
              </label>
              <Input
                disabled={repairMode}
                value={form.detailsOnPurchase}
                onChange={(e) => setForm({ ...form, detailsOnPurchase: e.target.value })}
                placeholder="Falta disco, pantalla rota, sin batería..."
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Trabajo hecho (opcional)
              </label>
              <Input
                value={form.workDone}
                onChange={(e) => setForm({ ...form, workDone: e.target.value })}
                placeholder="Disco instalado, limpieza, carga nueva..."
              />
            </div>
            {!editing ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Cantidad *</label>
                  <Input
                    required
                    type="number"
                    step="1"
                    min="1"
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                    placeholder="1"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Costo total (lote) (opcional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.totalPrice}
                    onChange={(e) => setForm({ ...form, totalPrice: e.target.value })}
                    placeholder="3000"
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Cantidad en stock
                </label>
                <Input
                  disabled={repairMode}
                  type="number"
                  step="1"
                  min="0"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  placeholder="1"
                />
              </div>
            )}
            {!editing && form.totalPrice !== '' && Number(form.quantity) > 1 ? (
              <p className="text-xs text-muted-foreground">
                Costo unitario: {formatMoney(Number(form.totalPrice) / Number(form.quantity))} por
                unidad
              </p>
            ) : null}
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Precio compra
                  {!(Number(form.quantity) > 1 && form.totalPrice !== '') ? ' *' : ' (opcional)'}
                </label>
                <Input
                  disabled={repairMode}
                  required={!(Number(form.quantity) > 1 && form.totalPrice !== '')}
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.purchasePrice}
                  onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                  placeholder="80"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Precio venta (opcional)
                </label>
                <Input
                  disabled={repairMode}
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.expectedPrice}
                  onChange={(e) => setForm({ ...form, expectedPrice: e.target.value })}
                  placeholder="150"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Precio mínimo venta (opcional)
                </label>
                <Input
                  disabled={repairMode}
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.minPrice}
                  onChange={(e) => setForm({ ...form, minPrice: e.target.value })}
                  placeholder="120"
                />
              </div>
            </div>
            {editing && (
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Costo en refacciones (opcional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.partsCost}
                    onChange={(e) => setForm({ ...form, partsCost: e.target.value })}
                    placeholder="0"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Notas (opcional)
                  </label>
                  <Input
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Pantalla de otro lote..."
                  />
                </div>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Estado</label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecciona un estado" />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCT_STATUSES.filter((s) => s.value !== 'sold').map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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

      <Dialog open={sellOpen} onOpenChange={setSellOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vender producto</DialogTitle>
          </DialogHeader>
          {sellTarget ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                confirmSell()
              }}
              className="flex flex-col gap-4"
            >
              <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                {sellTarget.description}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Cantidad *</label>
                  <Input
                    required
                    type="number"
                    step="1"
                    min="1"
                    max={sellTarget.quantity}
                    value={sellQuantity}
                    onChange={(e) => setSellQuantity(e.target.value)}
                    placeholder="1"
                  />
                  <p className="text-xs text-muted-foreground">En stock: {sellTarget.quantity}</p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Precio real de venta *
                  </label>
                  <Input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    autoFocus
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    placeholder="Precio acordado con el cliente"
                  />
                </div>
              </div>
              {sellQuantity !== '' && sellPrice !== '' ? (
                <p className="text-xs text-muted-foreground">
                  Ingreso estimado: {formatMoney(Number(sellQuantity) * Number(sellPrice))}
                </p>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSellOpen(false)}
                  disabled={selling}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={selling}>
                  {selling ? 'Vendiendo...' : 'Confirmar venta'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={partsOpen} onOpenChange={setPartsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar a partes</DialogTitle>
          </DialogHeader>
          {partsTarget ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                confirmParts()
              }}
              className="flex flex-col gap-4"
            >
              <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                {partsTarget.description} · en stock: {partsTarget.quantity}
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Cantidad a enviar *
                </label>
                <Input
                  required
                  type="number"
                  step="1"
                  min="1"
                  max={partsTarget.quantity}
                  value={partsUnits}
                  onChange={(e) => setPartsUnits(e.target.value)}
                  placeholder="1"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  ¿Por qué falla o qué le falta? (opcional)
                </label>
                <Input
                  value={partsReason}
                  onChange={(e) => setPartsReason(e.target.value)}
                  placeholder="No prende, madre dañada..."
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  ¿Se tomó algo para otra? (opcional)
                </label>
                <Input
                  value={partsTaken}
                  onChange={(e) => setPartsTaken(e.target.value)}
                  placeholder="Pantalla, teclado..."
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPartsOpen(false)}
                  disabled={scrapping}
                >
                  Cancelar
                </Button>
                <Button type="submit" variant="destructive" disabled={scrapping}>
                  {scrapping ? 'Enviando...' : 'Enviar a partes'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
