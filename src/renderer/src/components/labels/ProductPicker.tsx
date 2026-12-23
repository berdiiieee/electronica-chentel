import { useMemo, useState, type ReactElement } from 'react'
import { PackageSearch, X } from 'lucide-react'
import { Autocomplete } from '@/components/common/Autocomplete'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { productOptions } from '@/lib/labels'
import type { Product } from '@/types'

/** Tomar los datos de Mis productos. Es opcional: todo se puede escribir a mano. */
export function ProductPicker({
  products,
  product,
  onPick
}: Readonly<{
  products: Product[]
  product: Product | null
  onPick: (product: Product | null) => void
}>): ReactElement | null {
  const [query, setQuery] = useState('')
  const options = useMemo(() => productOptions(products), [products])
  const names = useMemo(() => [...options.keys()], [options])

  if (product)
    return (
      <div className="flex items-center gap-3 rounded-lg bg-black/[0.04] py-1.5 pr-1.5 pl-3.5 text-base">
        <PackageSearch className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 truncate" title={product.description}>
          <span className="text-muted-foreground">De Mis productos:</span>{' '}
          <span className="font-semibold">{product.description}</span>
        </span>
        <Button variant="ghost" size="sm" onClick={() => onPick(null)}>
          <X aria-hidden /> Quitar
        </Button>
      </div>
    )

  if (names.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="label-product">Tomar los datos de Mis productos (opcional)</Label>
      <Autocomplete
        id="label-product"
        value={query}
        suggestions={names}
        placeholder="Busca el producto, o escribe abajo a mano"
        emptyHint={(v) => `No hay productos con “${v}”: escribe los datos abajo`}
        onChange={(v) => {
          const found = options.get(v)
          setQuery(found ? '' : v)
          if (found) onPick(found)
        }}
      />
    </div>
  )
}
