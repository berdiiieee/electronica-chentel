import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement
} from 'react'
import { ChevronDown, Loader2, Minus, PackagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { MissingFields } from '@/components/common/MissingFields'
import { MoneyInput } from '@/components/common/MoneyInput'
import { SearchBox } from '@/components/common/SearchBox'
import { StatusTabs, type TabOption } from '@/components/common/StatusTabs'
import { ROW, TABLE, TD, TH, THEAD } from '@/components/common/table-styles'
import { TableScroll } from '@/components/common/TableScroll'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { formatDate, formatMoney, normalizeText } from '@/lib/format'
import { groupParts, originLine, partToUse, type PartGroup } from '@/lib/parts'
import { useLiveRefresh } from '@/lib/system'
import { cn } from '@/lib/utils'
import type { Part } from '@/types'
import { pageClass } from '@/components/layout/page-layout'

type Tab = 'available' | 'out'
const TABS: TabOption<Tab>[] = [
  { value: 'available', label: 'Disponibles', tone: 'emerald' },
  { value: 'out', label: 'Agotadas', tone: 'gray' }
]

type OpenDialog =
  | { kind: 'new' }
  | { kind: 'add'; group: PartGroup }
  | { kind: 'edit'; part: Part }
  | null

const errorText = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback

export default function Partes(): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const [parts, setParts] = useState<Part[]>([])
  const [tab, setTab] = useState<Tab>('available')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const requestId = useRef(0)

  const load = useCallback(async (live = false): Promise<void> => {
    const id = ++requestId.current
    if (!live) setLoading(true)
    try {
      const list = await api<Part[]>('/parts', { retry: 2 })
      if (id !== requestId.current) return
      setParts(list)
      setError('')
    } catch (err) {
      if (id === requestId.current) setError(errorText(err, 'No se pudieron cargar las partes'))
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => void load(), 0)
    return () => clearTimeout(t)
  }, [load])
  // Se recarga sola si cambian los datos (en esta PC o en la otra)
  useLiveRefresh(['Part', 'Product'], () => void load(true))

  const groups = groupParts(parts)
  const q = normalizeText(search)
  const matching = q ? groups.filter((g) => g.key.includes(q)) : groups
  const counts = {
    available: matching.filter((g) => g.total > 0).length,
    out: matching.filter((g) => g.total === 0).length
  }
  const shown = matching.filter((g) => (tab === 'available' ? g.total > 0 : g.total === 0))

  function replace(updated: Part): void {
    setParts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
  }

  async function takeOne(part: Part | null, name: string): Promise<void> {
    if (!part) return
    setBusy(part.id)
    try {
      const updated = await api<Part>(`/parts/${part.id}/use`, { method: 'POST', body: '{}' })
      replace(updated)
      const left = groupParts(parts.map((p) => (p.id === updated.id ? updated : p))).find(
        (g) => g.key === normalizeText(name).replace(/\s+/g, ' ')
      )?.total
      toast({
        title: `Usaste 1: ${name}`,
        description: left === 0 ? 'Ya no quedan: pasó a “Agotadas”.' : `Quedan ${left}.`
      })
    } catch (err) {
      toast({
        title: 'No se pudo descontar',
        description: errorText(err, ''),
        variant: 'destructive'
      })
    } finally {
      setBusy(null)
    }
  }

  async function trash(part: Part): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar “${part.name}” a la Papelera?`,
      description: 'Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    setBusy(part.id)
    try {
      await api(`/parts/${part.id}`, { method: 'DELETE' })
      setParts((prev) => prev.filter((p) => p.id !== part.id))
      toast({ title: 'Parte mandada a la Papelera' })
    } catch (err) {
      toast({ title: 'No se pudo', description: errorText(err, ''), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  function toggle(key: string): void {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <div className={pageClass('list')}>
      {confirmDialog}
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <SearchBox
            value={search}
            onChange={setSearch}
            label="Buscar partes"
            placeholder="Buscar parte por nombre"
          />
        </div>
        <Button size="lg" onClick={() => setDialog({ kind: 'new' })}>
          <PackagePlus aria-hidden /> Nueva parte
        </Button>
      </div>

      <StatusTabs
        tabs={TABS}
        value={tab}
        onChange={setTab}
        label="Existencia de las partes"
        counts={loading && parts.length === 0 ? null : counts}
      />

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
        >
          {error}
        </p>
      )}

      {loading && parts.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando partes…
        </p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-6 py-14 text-center text-lg text-muted-foreground">
          {q
            ? `No hay partes ${tab === 'available' ? 'disponibles' : 'agotadas'} que coincidan con “${search.trim()}”.`
            : tab === 'available'
              ? 'No hay partes disponibles.'
              : 'No hay partes agotadas.'}
        </div>
      ) : (
        <TableScroll key={tab} rows={shown.length}>
          <table className={TABLE} aria-label="Partes">
            <colgroup>
              <col />
              <col className="w-[9rem]" />
              <col className="w-[30rem]" />
            </colgroup>
            <thead className={THEAD}>
              <tr>
                <th className={TH}>Parte</th>
                <th className={cn(TH, 'text-right')}>Quedan</th>
                <th className={TH}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((g) => {
                const expanded = open.has(g.key)
                const origin = originLine(g)
                const next = partToUse(g)
                return (
                  <Fragment key={g.key}>
                    <tr data-group className={cn(ROW, expanded && 'border-b-0')}>
                      <td className={TD}>
                        <span className="block truncate font-semibold" title={g.name}>
                          {g.name}
                        </span>
                        {origin && (
                          <span className="block truncate text-sm text-muted-foreground">
                            {origin}
                          </span>
                        )}
                      </td>
                      <td
                        className={cn(
                          TD,
                          'text-right text-xl font-bold whitespace-nowrap',
                          g.total === 0 && 'text-base font-semibold text-muted-foreground'
                        )}
                      >
                        {g.total === 0 ? 'Agotada' : g.total}
                      </td>
                      <td className={TD}>
                        <div className="flex items-center justify-end gap-2">
                          {g.total > 0 && (
                            <Button
                              disabled={busy !== null}
                              onClick={() => void takeOne(next, g.name)}
                            >
                              <Minus aria-hidden /> Usé 1
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() => setDialog({ kind: 'add', group: g })}
                          >
                            <Plus aria-hidden /> Compré más
                          </Button>
                          <Button
                            variant="outline"
                            aria-expanded={expanded}
                            onClick={() => toggle(g.key)}
                          >
                            <ChevronDown
                              className={cn('transition-transform', expanded && 'rotate-180')}
                              aria-hidden
                            />
                            {expanded ? 'Ocultar detalle' : `Ver detalle (${g.parts.length})`}
                          </Button>
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className={cn(ROW, 'bg-secondary/40')}>
                        <td colSpan={3} className="px-3 pb-3">
                          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
                            {g.parts.map((p) => (
                              <PartLine
                                key={p.id}
                                part={p}
                                busy={busy !== null}
                                onUse={() => void takeOne(p, p.name)}
                                onEdit={() => setDialog({ kind: 'edit', part: p })}
                                onTrash={() => void trash(p)}
                              />
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </TableScroll>
      )}

      {dialog?.kind === 'edit' && (
        <EditPartDialog
          part={dialog.part}
          onClose={() => setDialog(null)}
          onDone={(p) => {
            setDialog(null)
            replace(p)
            toast({ title: 'Cambios guardados' })
          }}
        />
      )}
      {(dialog?.kind === 'new' || dialog?.kind === 'add') && (
        <NewPartDialog
          group={dialog.kind === 'add' ? dialog.group : null}
          onClose={() => setDialog(null)}
          onDone={(p) => {
            setDialog(null)
            setParts((prev) => [p, ...prev])
            toast({ title: `Guardado: ${p.quantity} × ${p.name}` })
            if (tab === 'out') setTab('available')
          }}
        />
      )}
    </div>
  )
}

function PartLine({
  part: p,
  busy,
  onUse,
  onEdit,
  onTrash
}: Readonly<{
  part: Part
  busy: boolean
  onUse: () => void
  onEdit: () => void
  onTrash: () => void
}>): ReactElement {
  const from =
    p.origin === 'from_product'
      ? `De “${p.sourceProduct?.description ?? 'un producto borrado'}”${p.sourceProduct?.deletedAt ? ' (en la Papelera)' : ''}`
      : `Comprada${p.purchasePrice !== null ? ` a ${formatMoney(p.purchasePrice)}` : ''}`
  const why = [p.reason && `Motivo: ${p.reason}`, p.takenNote && `Se tomó: ${p.takenNote}`]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium">
          {from} · <span className="text-muted-foreground">{formatDate(p.createdAt)}</span>
        </p>
        {why && <p className="text-base text-muted-foreground">{why}</p>}
      </div>
      <p className="w-24 text-lg font-semibold">
        {p.quantity === 0 ? 'Agotada' : `${p.quantity} pza${p.quantity === 1 ? '' : 's'}`}
      </p>
      {p.quantity > 0 && (
        <Button variant="outline" disabled={busy} onClick={onUse}>
          <Minus aria-hidden /> Usé 1
        </Button>
      )}
      <Button variant="outline" disabled={busy} onClick={onEdit}>
        <Pencil aria-hidden /> Editar
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Mandar a la Papelera: ${p.name}`}
        className="text-destructive"
        disabled={busy}
        onClick={onTrash}
      >
        <Trash2 aria-hidden />
      </Button>
    </li>
  )
}

function NewPartDialog({
  group,
  onClose,
  onDone
}: Readonly<{
  group: PartGroup | null
  onClose: () => void
  onDone: (p: Part) => void
}>): ReactElement {
  const [name, setName] = useState(group?.name ?? '')
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const qty = Number(quantity)
  const missing: string[] = []
  if (!name.trim()) missing.push('nombre')
  if (!Number.isInteger(qty) || qty < 1) missing.push('cantidad (1 o más)')

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const created = await api<Part>('/parts', {
        method: 'POST',
        body: JSON.stringify({
          name,
          quantity: qty,
          purchasePrice: price.trim() === '' ? null : Number(price)
        })
      })
      onDone(created)
    } catch (err) {
      setError(errorText(err, 'No se pudo guardar'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">
            {group ? `Compré más: ${group.name}` : 'Nueva parte'}
          </DialogTitle>
          <DialogDescription className="text-base">
            Piezas que compraste para usar en reparaciones.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
          {!group && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="np-name">Nombre *</Label>
              <Input
                id="np-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Capacitor 1000 µF"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="np-qty">¿Cuántas? *</Label>
              <Input
                id="np-qty"
                autoFocus={!!group}
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="np-price">Costo de cada una</Label>
              <MoneyInput id="np-price" value={price} onChange={setPrice} />
            </div>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
            >
              {error}
            </p>
          )}
          <MissingFields missing={missing} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || missing.length > 0}>
              {busy ? 'Guardando…' : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EditPartDialog({
  part,
  onClose,
  onDone
}: Readonly<{ part: Part; onClose: () => void; onDone: (p: Part) => void }>): ReactElement {
  const fromProduct = part.origin === 'from_product'
  const initialPrice = part.purchasePrice === null ? '' : String(part.purchasePrice)
  const [name, setName] = useState(part.name)
  const [quantity, setQuantity] = useState(String(part.quantity))
  const [price, setPrice] = useState(initialPrice)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const qty = Number(quantity)
  const missing: string[] = []
  if (!name.trim()) missing.push('nombre')
  if (quantity.trim() === '' || !Number.isInteger(qty) || qty < 0)
    missing.push('cantidad (0 o más)')

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault()
    // Solo lo que cambió
    const changes: Record<string, unknown> = {}
    if (name.trim() !== part.name) changes.name = name.trim()
    if (qty !== part.quantity) changes.quantity = qty
    if (price.trim() !== initialPrice)
      changes.purchasePrice = price.trim() === '' ? null : Number(price)
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    setBusy(true)
    setError('')
    try {
      onDone(await api<Part>(`/parts/${part.id}`, { method: 'PUT', body: JSON.stringify(changes) }))
    } catch (err) {
      setError(errorText(err, 'No se pudo guardar'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Editar parte</DialogTitle>
          <DialogDescription className="text-base">
            {fromProduct
              ? `Salió de “${part.sourceProduct?.description ?? 'un producto'}”: su nombre no se cambia.`
              : 'Con 0 piezas pasa a “Agotadas”.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ep-name">Nombre *</Label>
            <Input
              id="ep-name"
              disabled={fromProduct}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-qty">Piezas que quedan *</Label>
              <Input
                id="ep-qty"
                autoFocus
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ep-price">Costo de cada una</Label>
              <MoneyInput id="ep-price" value={price} onChange={setPrice} />
            </div>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
            >
              {error}
            </p>
          )}
          <MissingFields missing={missing} />
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={busy || missing.length > 0}>
              {busy ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
