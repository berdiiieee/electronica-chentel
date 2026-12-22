import type { ReactElement } from 'react'
import {
  CircleDollarSign,
  MoreHorizontal,
  Pencil,
  PackageCheck,
  Recycle,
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
import { formatDate, formatMoney } from '@/lib/format'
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
  | 'edit'
  | 'to-parts'
  | 'from-parts'
  | 'for-sale'
  | 'in-progress'
  | 'trash'

function Amount({
  label,
  value,
  sub,
  className
}: Readonly<{ label: string; value: string; sub?: string; className?: string }>): ReactElement {
  return (
    <div className="min-w-28">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn('text-lg font-semibold', className)}>{value}</p>
      {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
    </div>
  )
}

export function ProductRow({
  product: p,
  showStatus,
  busy,
  onAction
}: Readonly<{
  product: Product
  /** Al buscar se mezclan estados: se muestra cuál es cada uno */
  showStatus: boolean
  busy: boolean
  onAction: (action: ProductAction, product: Product) => void
}>): ReactElement {
  const status = p.status as ProductStatus
  const canSell = p.quantity > 0 && (status === 'in_progress' || status === 'for_sale')
  const returnable = returnableUnits(p)
  const lastSale = p.sales?.[p.sales.length - 1]
  const gain = hasResult(p) ? profit(p) : null
  const stock = stockLine(p)
  const extra = [
    p.detailsOnPurchase && `Venía: ${p.detailsOnPurchase}`,
    p.workDone && `Se le hizo: ${p.workDone}`
  ]
    .filter(Boolean)
    .join(' · ')
  const notes = cleanNotes(p)

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            {p.description}
            {showStatus && (
              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-sm font-semibold text-foreground">
                {PRODUCT_STATUS_LABEL[status] ?? p.status}
              </span>
            )}
          </p>
          {extra && <p className="text-base text-muted-foreground">{extra}</p>}
          {notes && (
            <p className="line-clamp-2 text-base whitespace-pre-line text-muted-foreground">
              {notes}
            </p>
          )}
          <p className="text-base">
            {stock && <span className="font-medium">{stock} · </span>}
            <span className="text-muted-foreground">Comprado el {formatDate(p.createdAt)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-6">
          <Amount
            label="Costo"
            value={formatMoney(totalCost(p))}
            sub={p.partsCost > 0 ? `${formatMoney(p.partsCost)} en refacciones` : undefined}
          />
          {status === 'sold' && lastSale ? (
            <Amount
              label="Se vendió en"
              value={formatMoney(lastSale.unitPrice)}
              sub={formatDate(lastSale.soldAt)}
            />
          ) : (
            <Amount
              label="Precio"
              value={formatMoney(p.expectedPrice)}
              sub={p.minPrice !== null ? `Mínimo ${formatMoney(p.minPrice)}` : undefined}
            />
          )}
          <Amount
            label="Ganancia"
            value={gain === null ? '—' : signedMoney(gain)}
            className={
              gain === null
                ? 'text-muted-foreground'
                : gain < 0
                  ? 'text-red-700'
                  : 'text-emerald-700'
            }
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canSell && (
          <Button
            size="lg"
            className="h-12 px-6"
            disabled={busy}
            onClick={() => onAction('sell', p)}
          >
            <CircleDollarSign aria-hidden /> Vender
          </Button>
        )}
        {status === 'scrapped' && returnable > 0 && (
          <Button
            size="lg"
            className="h-12 px-6"
            disabled={busy}
            onClick={() => onAction('from-parts', p)}
          >
            <Wrench aria-hidden /> Regresar de partes
          </Button>
        )}
        {status === 'in_progress' && p.quantity > 0 && (
          <Button
            variant="outline"
            size="lg"
            className="h-12"
            disabled={busy}
            onClick={() => onAction('for-sale', p)}
          >
            <PackageCheck aria-hidden /> Ya está listo
          </Button>
        )}
        <Button
          variant="outline"
          size="lg"
          className="h-12"
          disabled={busy}
          onClick={() => onAction('edit', p)}
        >
          <Pencil aria-hidden /> Editar
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="lg" className="ml-auto h-12" disabled={busy}>
              <MoreHorizontal aria-hidden /> Más
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-64">
            {status === 'for_sale' && (
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('in-progress', p)}>
                <Undo2 aria-hidden /> Regresar a “En proceso”
              </DropdownMenuItem>
            )}
            {p.quantity > 0 && (
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction('to-parts', p)}>
                <Recycle aria-hidden /> Mandar a partes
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
    </div>
  )
}
