import { useRef, type ReactElement } from 'react'
import {
  CircleDollarSign,
  MoreHorizontal,
  Pencil,
  PackageCheck,
  Recycle,
  Tag,
  Trash2,
  Undo2,
  Wrench
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { MENU_ITEM } from '@/components/common/menu'
import { ROW, TABLE, TD, TH, THEAD } from '@/components/common/table-styles'
import { formatDate, formatMoney } from '@/lib/format'
import { useContainerRem } from '@/lib/use-container-rem'
import {
  PRODUCT_STATUS_LABEL,
  cleanNotes,
  hasResult,
  profit,
  returnableUnits,
  signedMoney,
  stockLine,
  totalCost,
  type ProductStatus
} from '@/lib/products'
import { cn } from '@/lib/utils'
import type { Product } from '@/types'

export type ProductAction =
  | 'sell'
  | 'undo-sale'
  | 'edit'
  | 'to-parts'
  | 'from-parts'
  | 'for-sale'
  | 'in-progress'
  | 'label'
  | 'trash'

/** Tabla de productos: cada renglón con sus números y sus botones. */
export function ProductsTable({
  products,
  showStatus,
  busyId,
  onAction
}: Readonly<{
  products: Product[]
  /** Al buscar se mezclan estados: se muestra cuál es cada uno */
  showStatus: boolean
  busyId: string | null
  onAction: (action: ProductAction, product: Product) => void
}>): ReactElement {
  const ref = useRef<HTMLTableElement>(null)
  const width = useContainerRem(ref)
  // Sin espacio para el nombre (ventana chica o letra Grande) se quita "Comprado"
  // y el botón "Etiqueta" pasa al menú "Más"
  const numbers = 9 + 9 + 8 + (showStatus ? 8 : 0)
  const showLabel = !width || width >= numbers + 32 + 14
  const actions = showLabel ? 32 : 27
  const showBought = !width || width >= numbers + actions + 8 + 18
  return (
    <table ref={ref} className={TABLE} aria-label="Productos">
      <colgroup>
        <col />
        {showStatus && <col className="w-[8rem]" />}
        {showBought && <col className="w-[8rem]" />}
        <col className="w-[9rem]" />
        <col className="w-[9rem]" />
        <col className="w-[8rem]" />
        <col className={showLabel ? 'w-[32rem]' : 'w-[27rem]'} />
      </colgroup>
      <thead className={THEAD}>
        <tr>
          <th className={TH}>Producto</th>
          {showStatus && <th className={TH}>Estado</th>}
          {showBought && <th className={TH}>Comprado</th>}
          <th className={cn(TH, 'text-right')}>Costo</th>
          <th className={cn(TH, 'text-right')}>Precio</th>
          <th className={cn(TH, 'text-right')}>Ganancia</th>
          <th className={TH}>
            <span className="sr-only">Acciones</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {products.map((p) => (
          <ProductTableRow
            key={p.id}
            product={p}
            showStatus={showStatus}
            showBought={showBought}
            showLabel={showLabel}
            busy={busyId === p.id}
            onAction={onAction}
          />
        ))}
      </tbody>
    </table>
  )
}

function Money({
  value,
  sub,
  className
}: Readonly<{ value: string; sub?: string; className?: string }>): ReactElement {
  return (
    <>
      <span className={cn('block font-semibold whitespace-nowrap', className)}>{value}</span>
      {sub && <span className="block text-sm whitespace-nowrap text-muted-foreground">{sub}</span>}
    </>
  )
}

function ProductTableRow({
  product: p,
  showStatus,
  showBought,
  showLabel,
  busy,
  onAction
}: Readonly<{
  product: Product
  showStatus: boolean
  showBought: boolean
  showLabel: boolean
  busy: boolean
  onAction: (action: ProductAction, product: Product) => void
}>): ReactElement {
  const status = p.status as ProductStatus
  const canSell = p.quantity > 0 && (status === 'in_progress' || status === 'for_sale')
  const labelButton = showLabel && canSell && status === 'for_sale'
  const returnable = returnableUnits(p)
  const lastSale = p.sales?.[p.sales.length - 1]
  const gain = hasResult(p) ? profit(p) : null
  const stock = stockLine(p)
  const extra = [
    p.detailsOnPurchase && `Venía: ${p.detailsOnPurchase}`,
    p.workDone && `Se le hizo: ${p.workDone}`,
    cleanNotes(p)
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <tr className={ROW}>
      <td className={TD}>
        <span className="block truncate font-semibold" title={p.description}>
          {p.description}
        </span>
        {(stock || extra) && (
          <span className="line-clamp-2 text-sm text-muted-foreground" title={extra}>
            {stock && <span className="font-medium text-foreground">{stock}</span>}
            {stock && extra && ' · '}
            {extra}
          </span>
        )}
      </td>
      {showStatus && (
        <td className={TD}>
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap">
            {PRODUCT_STATUS_LABEL[status] ?? p.status}
          </span>
        </td>
      )}
      {showBought && (
        <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>
          {formatDate(p.createdAt)}
        </td>
      )}
      <td className={cn(TD, 'text-right')}>
        <Money
          value={formatMoney(totalCost(p))}
          sub={p.partsCost > 0 ? `${formatMoney(p.partsCost)} en refacciones` : undefined}
        />
      </td>
      <td className={cn(TD, 'text-right')}>
        {status === 'sold' && lastSale ? (
          <Money
            value={formatMoney(lastSale.unitPrice)}
            sub={`Vendido ${formatDate(lastSale.soldAt)}`}
          />
        ) : (
          <Money
            value={formatMoney(p.expectedPrice)}
            sub={p.minPrice !== null ? `Mínimo ${formatMoney(p.minPrice)}` : undefined}
          />
        )}
      </td>
      <td className={cn(TD, 'text-right')}>
        <Money
          value={gain === null ? '—' : signedMoney(gain)}
          className={
            gain === null ? 'text-muted-foreground' : gain < 0 ? 'text-red-700' : 'text-emerald-700'
          }
        />
      </td>
      <td className={TD}>
        <div className="flex items-center justify-end gap-2">
          {canSell && (
            <Button disabled={busy} onClick={() => onAction('sell', p)}>
              <CircleDollarSign aria-hidden /> Vender
            </Button>
          )}
          {status === 'scrapped' && returnable > 0 && (
            <Button disabled={busy} onClick={() => onAction('from-parts', p)}>
              <Wrench aria-hidden /> Regresar de partes
            </Button>
          )}
          {status === 'in_progress' && p.quantity > 0 && (
            <Button variant="outline" disabled={busy} onClick={() => onAction('for-sale', p)}>
              <PackageCheck aria-hidden /> Ya está listo
            </Button>
          )}
          {labelButton && (
            <Button variant="outline" disabled={busy} onClick={() => onAction('label', p)}>
              <Tag aria-hidden /> Etiqueta
            </Button>
          )}
          <Button variant="outline" disabled={busy} onClick={() => onAction('edit', p)}>
            <Pencil aria-hidden /> Editar
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" disabled={busy}>
                <MoreHorizontal aria-hidden /> Más
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-64">
              {status === 'for_sale' && (
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('in-progress', p)}>
                  <Undo2 aria-hidden /> Regresar a “En proceso”
                </DropdownMenuItem>
              )}
              {canSell && !labelButton && (
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('label', p)}>
                  <Tag aria-hidden /> Imprimir etiqueta
                </DropdownMenuItem>
              )}
              {p.quantity > 0 && (
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('to-parts', p)}>
                  <Recycle aria-hidden /> Mandar a partes
                </DropdownMenuItem>
              )}
              {lastSale && (
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('undo-sale', p)}>
                  <Undo2 aria-hidden /> Regresar a la venta…
                </DropdownMenuItem>
              )}
              {status !== 'scrapped' && returnable > 0 && (
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('from-parts', p)}>
                  <Wrench aria-hidden /> Regresar de partes
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className={MENU_ITEM}
                variant="destructive"
                onSelect={() => onAction('trash', p)}
              >
                <Trash2 aria-hidden /> Mandar a la Papelera
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  )
}
