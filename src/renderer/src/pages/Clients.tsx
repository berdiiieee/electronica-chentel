import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight, Loader2, Search, UserPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { MissingFields } from '@/components/common/MissingFields'
import { useLiveRefresh } from '@/lib/system'
import { api, ApiError } from '@/lib/api'
import { formatDate, formatPhone, onlyDigits } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import type { Client } from '@/types'

interface ClientRow extends Client {
  noteCount: number
  lastVisit: string | null
}

export default function Clients(): ReactElement {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [clients, setClients] = useState<ClientRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const requestId = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(
    (silent: boolean): void => {
      const id = ++requestId.current
      if (!silent) setLoading(true)
      const p = new URLSearchParams({ withStats: 'true' })
      if (query) p.set('q', query)
      api<ClientRow[]>(`/clients?${p.toString()}`)
        .then((rows) => {
          if (id !== requestId.current) return
          setClients(rows)
          setError('')
        })
        .catch((err) => {
          if (id === requestId.current)
            setError(err instanceof Error ? err.message : 'No se pudieron cargar los clientes')
        })
        .finally(() => {
          if (id === requestId.current) setLoading(false)
        })
    },
    [query]
  )

  useEffect(() => {
    const t = setTimeout(() => load(false), 0)
    return () => clearTimeout(t)
  }, [load])
  useLiveRefresh(['Client', 'ServiceNote'], () => load(true))

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-8 pt-6 pb-10">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            ref={searchRef}
            autoFocus
            aria-label="Buscar cliente"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && clients.length === 1 && query === search.trim())
                navigate(`/clients/${clients[0].id}`)
              if (e.key === 'Escape') setSearch('')
            }}
            placeholder="Buscar por nombre o teléfono"
            className="h-14 pr-12 pl-13 text-lg"
          />
          {search && (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              onClick={() => {
                setSearch('')
                searchRef.current?.focus()
              }}
              className="absolute top-1/2 right-3 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </div>
        <Button size="lg" className="h-14" onClick={() => setCreating(true)}>
          <UserPlus aria-hidden /> Nuevo cliente
        </Button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
        >
          {error}
        </p>
      )}

      {loading && clients.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando clientes…
        </p>
      ) : clients.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-6 py-14 text-center text-lg text-muted-foreground">
          {query ? `No hay clientes que coincidan con “${query}”.` : 'Todavía no hay clientes.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Clientes">
          {clients.map((c) => (
            <li key={c.id}>
              <Link
                to={`/clients/${c.id}`}
                className="grid grid-cols-[minmax(0,1fr)_11rem_9rem_10rem_1.5rem] items-center gap-5 rounded-xl border border-border bg-card px-5 py-4 transition-colors hover:border-primary/50 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
              >
                <span className="truncate text-lg font-semibold text-foreground">{c.name}</span>
                <span className="text-lg text-foreground">
                  {formatPhone(c.phone)}
                  {c.phoneCountry === 'us' && (
                    <span className="ml-1 text-sm text-muted-foreground">(EE. UU.)</span>
                  )}
                </span>
                <span className="text-base text-muted-foreground">
                  {c.noteCount === 0
                    ? 'Sin notas'
                    : c.noteCount === 1
                      ? '1 nota'
                      : `${c.noteCount} notas`}
                </span>
                <span className="text-base text-muted-foreground">
                  {c.lastVisit ? `Vino el ${formatDate(c.lastVisit)}` : '—'}
                </span>
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <NewClientDialog
          initialName={/\d/.test(search) ? '' : search.trim()}
          initialPhone={/\d/.test(search) ? onlyDigits(search) : ''}
          onCancel={() => setCreating(false)}
          onCreated={(c) => {
            setCreating(false)
            navigate(`/clients/${c.id}`)
          }}
        />
      )}
    </div>
  )
}

function NewClientDialog({
  initialName,
  initialPhone,
  onCancel,
  onCreated
}: Readonly<{
  initialName: string
  initialPhone: string
  onCancel: () => void
  onCreated: (c: Client) => void
}>): ReactElement {
  const [name, setName] = useState(initialName)
  const [phone, setPhone] = useState(initialPhone)
  const [isUS, setIsUS] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const missing: string[] = []
  if (!name.trim()) missing.push('nombre')
  if (onlyDigits(phone).length !== 10) missing.push('teléfono de 10 dígitos')

  async function save(): Promise<void> {
    setBusy(true)
    setError('')
    try {
      const c = await api<Client>('/clients', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          phone: onlyDigits(phone),
          phoneCountry: isUS ? 'us' : 'mx'
        })
      })
      toast({ title: `${c.name} quedó registrado` })
      onCreated(c)
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const existing = (err.data as { client?: Client })?.client
        setError(err.message)
        if (existing) {
          toast({ title: 'Ese teléfono ya tenía cliente', description: 'Te llevo a su ficha.' })
          onCreated(existing)
        }
      } else setError(err instanceof Error ? err.message : 'No se pudo guardar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Nuevo cliente</DialogTitle>
          <DialogDescription className="text-base">
            El teléfono identifica al cliente: dos personas pueden llamarse igual.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-client-name">Nombre *</Label>
            <Input
              id="new-client-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-client-phone">Teléfono (10 dígitos) *</Label>
            <Input
              id="new-client-phone"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="000 000 0000"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-base">
            <Switch checked={isUS} onCheckedChange={setIsUS} />
            Es un número de Estados Unidos (+1)
          </label>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
            >
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <MissingFields missing={missing} />
          <div className="flex gap-3">
            <Button variant="outline" size="lg" onClick={onCancel} disabled={busy}>
              Cancelar
            </Button>
            <Button size="lg" disabled={busy || missing.length > 0} onClick={() => void save()}>
              {busy ? 'Guardando…' : 'Guardar cliente'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
