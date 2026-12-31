import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Loader2, Search, UserPlus, X } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { LoadError } from '@/components/common/LoadError'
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
import { ClientsTable, type ClientRow } from '@/components/clients/ClientsTable'
import { useLiveRefresh } from '@/lib/system'
import { api, ApiError } from '@/lib/api'
import { PHONE_LENGTH, phoneDigits } from '@/lib/phone'
import { rememberPlace, useListPlace } from '@/lib/list-place'
import { useOpenOnly } from '@/lib/use-open-only'
import { usePhoneInput } from '@/lib/use-phone-input'
import { toast } from '@/hooks/use-toast'
import type { Client } from '@/types'
import { pageClass } from '@/components/layout/page-layout'
import { TableScroll } from '@/components/common/TableScroll'

const SHOW_STEP = 100

const LIST = '/clients'

/** "Clientes" en el menú empieza limpio, también si ya se está aquí */
export default function Clients(): ReactElement {
  return <ClientsList key={useLocation().key} />
}

function ClientsList(): ReactElement {
  const navigate = useNavigate()
  const place = useListPlace(LIST)
  const [search, setSearch] = useState(place.search)
  const [query, setQuery] = useState(place.search.trim())
  const [clients, setClients] = useState<ClientRow[]>([])
  /** De qué búsqueda son los que hay (mientras llegan los nuevos se quedan los de antes) */
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  // Se dibujan de 100 en 100 (al bajar se agregan más) para que no se trabe con miles
  const [drawn, setDrawn] = useState({ query, rows: Math.max(place.shown, SHOW_STEP) })
  const shown = drawn.query === query ? drawn.rows : SHOW_STEP
  const searchRef = useRef<HTMLInputElement>(null)
  const requestId = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])
  useEffect(() => rememberPlace(LIST, { search }), [search])
  useEffect(() => rememberPlace(LIST, { shown }), [shown])
  // Al regresar, lo buscado queda marcado: al teclear otra cosa se reemplaza
  useEffect(() => searchRef.current?.select(), [])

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
          setLoadedQuery(query)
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

  const upToDate = loadedQuery === query && query === search.trim()
  const openOnly = useOpenOnly(
    search,
    upToDate,
    clients.length === 1 ? () => navigate(`/clients/${clients[0].id}`) : undefined
  )

  return (
    <div className={pageClass('list')}>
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
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) openOnly()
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
        <Button size="lg" data-main-key className="h-14" onClick={() => setCreating(true)}>
          <UserPlus aria-hidden /> Nuevo cliente
        </Button>
      </div>

      {error && !loading && <LoadError error={error} onRetry={() => load(false)} />}

      {loading && clients.length === 0 ? (
        <p className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando clientes…
        </p>
      ) : clients.length === 0 ? (
        !error && (
          <p className="rounded-2xl border border-dashed border-border px-6 py-14 text-center text-lg text-muted-foreground">
            {query ? `No hay clientes que coincidan con “${query}”.` : 'Todavía no hay clientes.'}
          </p>
        )
      ) : (
        <>
          <p className="text-base text-muted-foreground">
            {query
              ? `${clients.length.toLocaleString('es-MX')} cliente${clients.length === 1 ? '' : 's'} con “${query}”`
              : `${clients.length.toLocaleString('es-MX')} clientes, los que vinieron más recientemente primero`}
          </p>
          <TableScroll
            key={query}
            list={LIST}
            view={query}
            rows={Math.min(shown, clients.length)}
            busy={!upToDate}
            hasMore={clients.length > shown}
            onEndReached={() => setDrawn({ query, rows: shown + SHOW_STEP })}
          >
            <ClientsTable clients={clients.slice(0, shown)} />
          </TableScroll>
        </>
      )}

      {creating && (
        <NewClientDialog
          // De lo buscado, los números son el teléfono y lo demás el nombre
          initialName={search
            .replace(/[+(]?\d[\d\s().-]*/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()}
          initialPhone={phoneDigits(search).slice(0, PHONE_LENGTH)}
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
  const [noPhone, setNoPhone] = useState(false)
  const phoneInput = usePhoneInput(phone, (digits, country) => {
    setPhone(digits)
    setNoPhone(false)
    if (country) setIsUS(country === 'us')
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const missing: string[] = []
  if (!name.trim()) missing.push('nombre')
  if (!noPhone && phone.length !== PHONE_LENGTH) missing.push('teléfono de 10 dígitos')

  async function save(): Promise<void> {
    setBusy(true)
    setError('')
    try {
      const c = await api<Client>('/clients', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          ...(!noPhone && { phone, phoneCountry: isUS ? 'us' : 'mx' })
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
            <Label htmlFor="new-client-phone">Teléfono (10 dígitos){noPhone ? '' : ' *'}</Label>
            <Input
              id="new-client-phone"
              inputMode="numeric"
              placeholder={noPhone ? 'Sin teléfono' : '000 000 0000'}
              {...phoneInput}
            />
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-base">
            <Switch checked={isUS} disabled={noPhone} onCheckedChange={setIsUS} />
            Es un número de Estados Unidos (+1)
          </label>
          <label className="flex cursor-pointer items-center gap-3 text-base">
            <Switch
              checked={noPhone}
              onCheckedChange={(v) => {
                setNoPhone(v)
                if (v) setPhone('')
              }}
            />
            No tiene teléfono (no se le avisa por WhatsApp)
          </label>
          {error && <InfoBar tone="error">{error}</InfoBar>}
          <MissingFields missing={missing} />
        </div>
        <DialogFooter className="items-center gap-3">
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
