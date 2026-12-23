import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement
} from 'react'
import { Link } from 'react-router-dom'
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
import { groupParts, originLine, partsToUse, type PartGroup } from '@/lib/parts'
import { useLiveRefresh } from '@/lib/system'
import { cn } from '@/lib/utils'
import type { ConsumeResult, Part, PartUse } from '@/types'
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
  /** "Usé…": de qué compras se descuenta, en orden */
  | { kind: 'use'; name: string; parts: Part[] }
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

  function replaceMany(updated: Part[]): Part[] {
    const byId = new Map(updated.map((p) => [p.id, p]))
    const next = parts.map((p) => byId.get(p.id) ?? p)
    setParts(next)
    return next
  }

  /** Después de "Usé…": cuántas quedan y un "Deshacer" por si fue un error. */
  function used(name: string, quantity: number, result: ConsumeResult): void {
    setDialog(null)
    const next = replaceMany(result.parts)
    const key = normalizeText(name).replace(/\s+/g, ' ')
    const left = groupParts(next).find((g) => g.key === key)?.total ?? 0
    const where = result.noteCode ? `En ${result.noteCode}. ` : ''
    toast({
      title: `Usaste ${quantity}: ${name}`,
      description: where + (left === 0 ? 'Ya no quedan: pasó a “Agotadas”.' : `Quedan ${left}.`),
      action: { label: 'Deshacer', onClick: () => void undo(name, result.useIds) }
    })
  }

  async function undo(name: string, useIds: string[]): Promise<void> {
    try {
      const { restored } = await api<{ restored: number }>('/parts/uses/undo', {
        method: 'POST',
        body: JSON.stringify({ useIds })
      })
      await load(true)
      toast({
        title: `Se deshizo: ${name}`,
        description: `${restored === 1 ? 'Regresó 1 pieza' : `Regresaron ${restored} piezas`}.`
      })
    } catch (err) {
      toast({
        title: 'No se pudo deshacer',
        description: errorText(err, ''),
        variant: 'destructive'
      })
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
                const toUse = partsToUse(g)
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
                              onClick={() => setDialog({ kind: 'use', name: g.name, parts: toUse })}
                            >
                              <Minus aria-hidden /> Usé…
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
                                onUse={() => setDialog({ kind: 'use', name: p.name, parts: [p] })}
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

      {dialog?.kind === 'use' && (
        <UseDialog
          name={dialog.name}
          parts={dialog.parts}
          onClose={() => setDialog(null)}
          onDone={(quantity, result) => used(dialog.name, quantity, result)}
        />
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
        {p.uses && p.uses.length > 0 && <UsesLine uses={p.uses} />}
      </div>
      <p className="w-24 text-lg font-semibold">
        {p.quantity === 0 ? 'Agotada' : `${p.quantity} pza${p.quantity === 1 ? '' : 's'}`}
      </p>
      {p.quantity > 0 && (
        <Button variant="outline" disabled={busy} onClick={onUse}>
          <Minus aria-hidden /> Usé…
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

/** "Usadas: 2 en ID-1012 (20 dic) · 1 sin decir en qué equipo (19 dic)" */
function UsesLine({ uses }: Readonly<{ uses: PartUse[] }>): ReactElement {
  return (
    <p className="text-base text-muted-foreground">
      Últimos usos:{' '}
      {uses.map((u, i) => {
        const item = u.noteItem
        const code = item
          ? item.note._count.items > 1
            ? `${item.note.ticketNumber}-${item.letter}`
            : item.note.ticketNumber
          : null
        return (
          <Fragment key={u.id}>
            {i > 0 && ' · '}
            {u.quantity} {code ? 'en ' : 'sin decir en qué equipo'}
            {code && item && (
              <Link
                to={`/notes/${item.note.id}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                {code}
              </Link>
            )}{' '}
            ({formatDate(u.createdAt)})
          </Fragment>
        )
      })}
    </p>
  )
}

/** El último equipo que se escribió, para no volver a teclearlo al usar varias piezas */
let lastCode: { code: string; at: number } | null = null
const LAST_CODE_MS = 30 * 60_000

function UseDialog({
  name,
  parts,
  onClose,
  onDone
}: Readonly<{
  name: string
  /** Las compras de donde se descuenta, en orden */
  parts: Part[]
  onClose: () => void
  onDone: (quantity: number, result: ConsumeResult) => void
}>): ReactElement {
  const available = parts.reduce((sum, p) => sum + p.quantity, 0)
  const [quantity, setQuantity] = useState('1')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Se decide al abrir (no cambia mientras el diálogo está abierto)
  const [recent] = useState(() =>
    lastCode && Date.now() - lastCode.at < LAST_CODE_MS ? lastCode.code : null
  )
  const qty = Number(quantity)
  const valid = Number.isInteger(qty) && qty >= 1 && qty <= available
  const missing: string[] = []
  if (!Number.isInteger(qty) || qty < 1) missing.push('cuántas usaste (1 o más)')
  else if (qty > available) missing.push(`no hay tantas: quedan ${available}`)

  function step(delta: number): void {
    const n = Number.isInteger(qty) ? qty : 1
    setQuantity(String(Math.min(available, Math.max(1, n + delta))))
  }

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      const result = await api<ConsumeResult>('/parts/consume', {
        method: 'POST',
        body: JSON.stringify({
          partIds: parts.map((p) => p.id),
          quantity: qty,
          noteCode: code.trim() || undefined
        })
      })
      if (result.noteCode) lastCode = { code: code.trim(), at: Date.now() }
      onDone(qty, result)
    } catch (err) {
      setError(errorText(err, 'No se pudo descontar'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Usé: {name}</DialogTitle>
          <DialogDescription className="text-base">
            {available === 1 ? 'Queda 1 pieza.' : `Quedan ${available} piezas.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="use-qty">¿Cuántas usaste?</Label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="Una menos"
                disabled={busy || !Number.isInteger(qty) || qty <= 1}
                onClick={() => step(-1)}
              >
                <Minus aria-hidden />
              </Button>
              <Input
                id="use-qty"
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                type="number"
                min="1"
                max={available}
                step="1"
                inputMode="numeric"
                className="h-14 w-24 [appearance:textfield] text-center text-2xl font-bold [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="Una más"
                disabled={busy || !Number.isInteger(qty) || qty >= available}
                onClick={() => step(1)}
              >
                <Plus aria-hidden />
              </Button>
              {available > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy || qty === available}
                  onClick={() => setQuantity(String(available))}
                >
                  Todas ({available})
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="use-code">¿En qué equipo? (si quieres)</Label>
            <Input
              id="use-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ID del equipo, ej. 1012 o 1012-B"
              autoComplete="off"
              className="max-w-xs"
            />
            <p className="text-sm text-muted-foreground">
              Así se ve en la nota y cuenta en lo que costó esa reparación.
            </p>
            {recent && code.trim() === '' && (
              <Button
                type="button"
                variant="outline"
                className="self-start"
                onClick={() => setCode(recent)}
              >
                Mismo equipo que hace rato: {recent}
              </Button>
            )}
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
            <Button type="submit" size="lg" disabled={busy || !valid}>
              {busy ? 'Descontando…' : `Descontar ${valid ? qty : ''}`.trim()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
