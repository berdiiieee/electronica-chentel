import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Loader2, PackagePlus } from 'lucide-react'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import { DateButton, PeriodFilterLine } from '@/components/common/PeriodPicker'
import { SearchBox } from '@/components/common/SearchBox'
import { StatusTabs, type TabOption } from '@/components/common/StatusTabs'
import { ProductsTable, type ProductAction } from '@/components/products/ProductsTable'
import {
  EditProductDialog,
  FromPartsDialog,
  NewProductDialog,
  SellDialog,
  ToPartsDialog,
  UndoSaleDialog
} from '@/components/products/ProductDialogs'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { formatMoney } from '@/lib/format'
import { inPeriod, periodName, periodRange, SHORT_PRESETS, type Period } from '@/lib/period'
import { plural } from '@/lib/stats'
import { undoTrash } from '@/lib/undo'
import type { ProductStatus } from '@/lib/products'
import { useLiveRefresh } from '@/lib/system'
import type { Product } from '@/types'
import { pageClass } from '@/components/layout/page-layout'
import { TableScroll } from '@/components/common/TableScroll'

/** Mismos colores que las notas: en proceso (ámbar), listo (azul), terminado (verde) */
const TABS: TabOption<ProductStatus>[] = [
  { value: 'in_progress', label: 'En proceso', tone: 'amber' },
  { value: 'for_sale', label: 'En venta', tone: 'blue' },
  { value: 'sold', label: 'Vendidos', tone: 'emerald' },
  { value: 'scrapped', label: 'A partes', tone: 'gray' }
]
const TAB_KEY = 'chentel-products-tab'

const EMPTY: Record<ProductStatus, string> = {
  in_progress: 'No hay productos en proceso.',
  for_sale: 'No hay productos en venta.',
  sold: 'Todavía no hay ventas.',
  scrapped: 'No hay productos mandados a partes.'
}

function savedTab(wanted?: string): ProductStatus {
  // Desde otra pantalla se puede pedir una pestaña ("Ver en Mis productos")
  const v = wanted ?? localStorage.getItem(TAB_KEY)
  return TABS.some((t) => t.value === v) ? (v as ProductStatus) : 'for_sale'
}

type OpenDialog =
  | { kind: 'new' }
  | { kind: 'edit' | 'sell' | 'undo-sale' | 'to-parts' | 'from-parts'; product: Product }
  | null

export default function Products(): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const navigate = useNavigate()
  const wantedTab = (useLocation().state as { tab?: string } | null)?.tab
  const [tab, setTab] = useState<ProductStatus>(() => savedTab(wantedTab))
  /** Solo para "Vendidos": lo que se vendió en esa fecha */
  const [period, setPeriod] = useState<Period | null>(null)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const requestId = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(
    async (live = false): Promise<void> => {
      const id = ++requestId.current
      if (!live) setLoading(true)
      try {
        const qs = query ? `?q=${encodeURIComponent(query)}` : ''
        const list = await api<Product[]>(`/products${qs}`, { retry: 2 })
        if (id !== requestId.current) return
        setProducts(list)
        setError('')
      } catch (err) {
        if (id !== requestId.current) return
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos')
      } finally {
        if (id === requestId.current) setLoading(false)
      }
    },
    [query]
  )

  useEffect(() => {
    const t = setTimeout(() => void load(), 0)
    return () => clearTimeout(t)
  }, [load])

  // Se recarga sola si cambian los datos (en esta PC o en la otra)
  useLiveRefresh(['Product', 'ProductSale', 'Part'], () => void load(true))

  function chooseTab(next: ProductStatus): void {
    setTab(next)
    localStorage.setItem(TAB_KEY, next)
  }

  /** Pone el producto actualizado en la lista y avisa si se cambió de pestaña. */
  function applyUpdate(updated: Product, message: string, saleId?: string): void {
    const before = products.find((p) => p.id === updated.id)
    setProducts((prev) =>
      before ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev]
    )
    const moved = !query && updated.status !== tab && (!before || before.status !== updated.status)
    // El nombre de la pestaña, tal como se lee arriba ("Vendidos")
    const where = TABS.find((t) => t.value === updated.status)?.label
    toast({
      title: message,
      description: moved ? `Ahora está en “${where}”.` : undefined,
      action: saleId
        ? { label: 'Deshacer', onClick: () => void undoSale(updated, saleId) }
        : undefined
    })
  }

  /** "Deshacer" justo después de vender: regresa completa esa venta */
  async function undoSale(product: Product, saleId: string): Promise<void> {
    try {
      const updated = await api<Product>(`/products/${product.id}/sales/${saleId}/undo`, {
        method: 'POST',
        body: JSON.stringify({})
      })
      applyUpdate(updated, 'Se quitó la venta')
    } catch (err) {
      toast({
        title: 'No se pudo deshacer la venta',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    }
  }

  async function setStatus(product: Product, status: 'for_sale' | 'in_progress'): Promise<void> {
    setBusyId(product.id)
    try {
      const updated = await api<Product>(`/products/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status })
      })
      applyUpdate(updated, status === 'for_sale' ? 'Listo para vender' : 'Regresó a “En proceso”')
    } catch (err) {
      toast({
        title: 'No se pudo cambiar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    } finally {
      setBusyId(null)
    }
  }

  async function trash(product: Product): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar “${product.description}” a la Papelera?`,
      description:
        'Sus partes se quedan en el inventario. Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    setBusyId(product.id)
    try {
      await api(`/products/${product.id}`, { method: 'DELETE' })
      setProducts((prev) => prev.filter((p) => p.id !== product.id))
      toast({
        title: 'Producto mandado a la Papelera',
        action: undoTrash('product', product.id, product.description)
      })
    } catch (err) {
      toast({
        title: 'No se pudo mandar a la Papelera',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    } finally {
      setBusyId(null)
    }
  }

  function onAction(action: ProductAction, product: Product): void {
    if (action === 'for-sale') void setStatus(product, 'for_sale')
    else if (action === 'in-progress') void setStatus(product, 'in_progress')
    else if (action === 'trash') void trash(product)
    else if (action === 'label') void navigate('/labels', { state: { productId: product.id } })
    else setDialog({ kind: action, product })
  }

  const counts = Object.fromEntries(
    TABS.map((t) => [t.value, products.filter((p) => p.status === t.value).length])
  ) as Record<ProductStatus, number>
  // Con fecha también salen los lotes de los que se vendió una parte y todavía queda
  const range = tab === 'sold' && period ? periodRange(period) : null
  const soldThen = products.map((p) => ({
    product: p,
    sales: range ? (p.sales ?? []).filter((s) => inPeriod(s.soldAt, range)) : []
  }))
  const sales = soldThen.flatMap((x) => x.sales)
  const units = sales.reduce((n, s) => n + s.quantity, 0)
  const shown = query
    ? products
    : range
      ? soldThen.filter((x) => x.sales.length > 0).map((x) => x.product)
      : products.filter((p) => p.status === tab)

  const close = (): void => setDialog(null)
  const done = (product: Product, message: string, saleId?: string): void => {
    setDialog(null)
    applyUpdate(product, message, saleId)
  }

  return (
    <div className={pageClass('list')}>
      {confirmDialog}
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <SearchBox
            value={search}
            onChange={setSearch}
            label="Buscar productos"
            placeholder="Buscar producto (en todas las pestañas)"
          />
        </div>
        <Button size="lg" data-main-key onClick={() => setDialog({ kind: 'new' })}>
          <PackagePlus aria-hidden /> Nuevo producto
        </Button>
      </div>

      {query ? (
        <p className="text-base text-muted-foreground">
          Buscando “{query}” en todos los productos.{' '}
          <button
            type="button"
            className="cursor-pointer font-semibold text-foreground underline underline-offset-4 hover:text-primary-hover"
            onClick={() => setSearch('')}
          >
            Quitar búsqueda
          </button>
        </p>
      ) : (
        <StatusTabs
          tabs={TABS}
          value={tab}
          onChange={chooseTab}
          label="Estado de los productos"
          counts={(loading || error) && products.length === 0 ? null : counts}
        />
      )}

      {!query && tab === 'sold' && (
        <div className="flex flex-wrap items-center gap-3">
          <DateButton
            value={period}
            onChange={setPeriod}
            presets={SHORT_PRESETS}
            active={!!period}
            label={period ? `Fecha de las ventas: ${periodName(period)}` : 'Fecha de las ventas'}
          >
            Fecha
          </DateButton>
          {period && (
            <PeriodFilterLine
              value={period}
              onChange={setPeriod}
              onClear={() => setPeriod(null)}
              what={
                sales.length === 0
                  ? undefined
                  : `${plural(units, 'vendido', 'vendidos')} por ${formatMoney(sales.reduce((n, s) => n + s.quantity * Number(s.unitPrice), 0))}`
              }
            />
          )}
        </div>
      )}

      {error && !loading && <LoadError error={error} onRetry={() => void load()} />}

      {loading && products.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando productos…
        </p>
      ) : shown.length === 0 ? (
        !(error && products.length === 0) && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
            <p className="text-lg text-muted-foreground">
              {query
                ? `No hay productos que coincidan con “${query}”.`
                : range
                  ? 'No se vendió nada en esa fecha.'
                  : EMPTY[tab]}
            </p>
          </div>
        )
      ) : (
        <TableScroll
          key={query ? `q:${query}` : `${tab}:${range?.label ?? ''}`}
          rows={shown.length}
        >
          <ProductsTable
            products={shown}
            showStatus={!!query || shown.some((p) => p.status !== tab)}
            busyId={busyId}
            onAction={onAction}
          />
        </TableScroll>
      )}

      {dialog?.kind === 'new' && <NewProductDialog onClose={close} onDone={done} />}
      {dialog?.kind === 'edit' && (
        <EditProductDialog product={dialog.product} onClose={close} onDone={done} />
      )}
      {dialog?.kind === 'sell' && (
        <SellDialog product={dialog.product} onClose={close} onDone={done} />
      )}
      {dialog?.kind === 'undo-sale' && (
        <UndoSaleDialog product={dialog.product} onClose={close} onDone={done} />
      )}
      {dialog?.kind === 'to-parts' && (
        <ToPartsDialog product={dialog.product} onClose={close} onDone={done} />
      )}
      {dialog?.kind === 'from-parts' && (
        <FromPartsDialog product={dialog.product} onClose={close} onDone={done} />
      )}
    </div>
  )
}
