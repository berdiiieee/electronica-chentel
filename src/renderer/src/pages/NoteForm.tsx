import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { Link, useBlocker, useNavigate } from 'react-router-dom'
import {
  ChevronDown,
  CircleCheck,
  CirclePlus,
  Gamepad2,
  Laptop,
  MessageCircle,
  Microwave,
  PcCase,
  PlugZap,
  Smartphone,
  Speaker,
  Tablet,
  Tv
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Autocomplete } from '@/components/common/Autocomplete'
import { ChoiceChips, type ChoiceOption } from '@/components/common/ChoiceChips'
import { ClientPicker, type ClientChoice } from '@/components/common/ClientPicker'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { MissingFields } from '@/components/common/MissingFields'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { formatPhone, normalizeText, onlyDigits } from '@/lib/format'
import { getLastTechnicianId, setLastTechnicianId } from '@/lib/preferences'
import { toast } from '@/hooks/use-toast'
import type {
  Client,
  ClientSearchResult,
  DeviceSuggestions,
  DeviceTypeResponse,
  ServiceNote,
  Technician
} from '@/types'

/** Botones grandes: los aparatos que más llegan al taller (valor = nombre en el catálogo). */
const DEVICE_TILES: ChoiceOption[] = [
  { value: 'TV / Television', label: 'TV', icon: Tv },
  { value: 'Smartphone', label: 'Celular', icon: Smartphone },
  { value: 'Laptop', label: 'Laptop', icon: Laptop },
  { value: 'PC', label: 'PC', icon: PcCase },
  { value: 'Tablet', label: 'Tablet', icon: Tablet },
  { value: 'Consola', label: 'Consola', icon: Gamepad2 },
  { value: 'Bocina / Altavoz', label: 'Bocina', icon: Speaker },
  { value: 'Microondas', label: 'Microondas', icon: Microwave },
  { value: 'Cargador / Fuente', label: 'Cargador / Fuente', icon: PlugZap }
]
const OTHER_TILE = '__otro__'

const QUICK_CHIPS = 8

const DEFAULT_NOTE_CHIPS = ['Con cargador', 'Sin cargador', 'Con control', 'Con cable de corriente']

interface CreatedNote {
  note: ServiceNote
  clientName: string
  clientPhone: string | null
  sendWhatsApp: boolean
}

export default function NoteForm(): ReactElement {
  const navigate = useNavigate()

  // Catálogos
  const [deviceTypes, setDeviceTypes] = useState<DeviceTypeResponse[]>([])
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [noteChips, setNoteChips] = useState<string[]>(DEFAULT_NOTE_CHIPS)
  // Sugerencias guardadas junto con el aparato al que pertenecen
  const [suggestionsFor, setSuggestionsFor] = useState<{
    key: string
    data: DeviceSuggestions
  } | null>(null)

  // Datos de la nota
  const [client, setClient] = useState<ClientChoice | null>(null)
  const [deviceType, setDeviceType] = useState('')
  const [brand, setBrand] = useState('')
  const [defect, setDefect] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const [model, setModel] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [estimatedCost, setEstimatedCost] = useState('')
  const [notes, setNotes] = useState('')
  const [receivedById, setReceivedById] = useState<string | null>(null)
  const [sendWhatsApp, setSendWhatsApp] = useState(true)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<CreatedNote | null>(null)

  const clientSearchRef = useRef<HTMLInputElement>(null)
  const deviceInputRef = useRef<HTMLInputElement>(null)
  const brandInputRef = useRef<HTMLInputElement>(null)
  const defectInputRef = useRef<HTMLInputElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)

  /* ---------------- carga inicial ---------------- */

  useEffect(() => {
    api<DeviceTypeResponse[]>('/device-types')
      .then((data) => setDeviceTypes(data.filter((d) => d.name !== 'Otro...')))
      .catch(() =>
        toast({
          title: 'No se pudo cargar la lista de aparatos',
          description: 'Puedes escribir el aparato a mano.',
          variant: 'destructive'
        })
      )
    api<Technician[]>('/technicians')
      .then((list) => {
        setTechnicians(list)
        const last = getLastTechnicianId()
        if (last && list.some((t) => t.id === last)) setReceivedById(last)
        else if (list.length === 1) setReceivedById(list[0].id)
      })
      .catch(() => setTechnicians([]))
    api<{ text: string }[]>('/note-suggestions')
      .then((data) => {
        if (data.length > 0) setNoteChips(data.map((d) => d.text))
      })
      .catch(() => undefined)
    clientSearchRef.current?.focus()
  }, [])

  /* ---------------- aparato (con sinónimos) ---------------- */

  /** Nombre oficial si lo escrito coincide con un aparato o con uno de sus sinónimos. */
  const resolveDevice = useCallback(
    (text: string): string | null => {
      const q = normalizeText(text)
      if (!q) return null
      const found = deviceTypes.find(
        (d) => normalizeText(d.name) === q || d.synonyms.some((s) => normalizeText(s.name) === q)
      )
      return found?.name ?? null
    },
    [deviceTypes]
  )

  const officialDevice = resolveDevice(deviceType)
  const deviceKey = officialDevice ?? deviceType.trim()
  const tileValue = DEVICE_TILES.some((t) => t.value === officialDevice) ? officialDevice : null

  const deviceNames = useMemo(() => deviceTypes.map((d) => d.name), [deviceTypes])
  const deviceFilter = useCallback(
    (item: string, q: string): boolean => {
      if (normalizeText(item).includes(q)) return true
      const type = deviceTypes.find((d) => d.name === item)
      return !!type?.synonyms.some((s) => normalizeText(s.name).includes(q))
    },
    [deviceTypes]
  )

  // Marcas y fallas más usadas para el aparato elegido
  useEffect(() => {
    if (!deviceKey) return
    const timer = setTimeout(() => {
      api<DeviceSuggestions>(`/device-types/${encodeURIComponent(deviceKey)}/suggestions`)
        .then((data) => setSuggestionsFor({ key: deviceKey, data }))
        .catch(() => undefined)
    }, 200)
    return () => clearTimeout(timer)
  }, [deviceKey])
  const suggestions = deviceKey && suggestionsFor?.key === deviceKey ? suggestionsFor.data : null

  function changeDevice(text: string): void {
    const before = resolveDevice(deviceType) ?? deviceType.trim()
    const after = resolveDevice(text) ?? text.trim()
    if (normalizeText(before) !== normalizeText(after)) {
      setBrand('')
      setDefect('')
    }
    setDeviceType(text)
  }

  function pickDeviceTile(value: string): void {
    if (value === OTHER_TILE) {
      changeDevice('')
      deviceInputRef.current?.focus()
      return
    }
    changeDevice(value)
    // Siguiente paso: la marca
    setTimeout(() => brandInputRef.current?.focus(), 0)
  }

  /* ---------------- notas rápidas ---------------- */

  const noteParts = notes
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)

  function toggleNoteChip(chip: string): void {
    const has = noteParts.some((p) => normalizeText(p) === normalizeText(chip))
    const next = has
      ? noteParts.filter((p) => normalizeText(p) !== normalizeText(chip))
      : [...noteParts, chip]
    setNotes(next.join(', '))
  }

  /* ---------------- validación ---------------- */

  const phoneTaken = client?.kind === 'new' && !!client.takenBy
  const clientReady =
    client?.kind === 'existing' ||
    (client?.kind === 'new' &&
      client.name.trim().length > 0 &&
      onlyDigits(client.phone).length === 10 &&
      !phoneTaken)
  const needsTechnician = technicians.length > 0

  const missing: string[] = []
  if (phoneTaken) missing.push('un teléfono que no sea de otro cliente')
  else if (!clientReady)
    missing.push(client?.kind === 'new' ? 'nombre y teléfono del cliente' : 'cliente')
  if (!deviceType.trim()) missing.push('aparato')
  if (!brand.trim()) missing.push('marca')
  if (!defect.trim()) missing.push('falla')
  if (needsTechnician && !receivedById) missing.push('quién recibió')
  const canSubmit = missing.length === 0 && !submitting

  const hasData =
    !!client ||
    !!deviceType.trim() ||
    !!brand.trim() ||
    !!defect.trim() ||
    !!model.trim() ||
    !!serialNumber.trim() ||
    !!notes.trim() ||
    !!estimatedCost.trim()

  /* ---------------- guardar ---------------- */

  async function handleSubmit(): Promise<void> {
    if (!canSubmit || !client) return
    setSubmitting(true)
    setError('')

    try {
      let clientId: string
      let clientName: string
      let clientPhone: string | null
      let phoneCountry: 'mx' | 'us' = 'mx'

      if (client.kind === 'existing') {
        clientId = client.client.id
        clientName = client.client.name
        clientPhone = client.client.phone
        phoneCountry = client.client.serviceNotes?.[0]?.phoneCountry === 'us' ? 'us' : 'mx'
      } else {
        try {
          const newClient = await api<Client>('/clients', {
            method: 'POST',
            body: JSON.stringify({ name: client.name.trim(), phone: onlyDigits(client.phone) })
          })
          clientId = newClient.id
          clientName = newClient.name
          clientPhone = newClient.phone
          phoneCountry = client.isUS ? 'us' : 'mx'
        } catch (err) {
          // El teléfono ya era de otro cliente: lo seleccionamos y pedimos revisar
          if (err instanceof ApiError && err.status === 409) {
            const existing = (err.data as { client?: Client })?.client
            if (existing) {
              setClient({
                kind: 'existing',
                client: { ...existing, serviceNotes: [] } as ClientSearchResult
              })
              setError(
                `Ese teléfono ya estaba registrado a nombre de ${existing.name}. Lo seleccioné; revisa que sea la persona correcta y vuelve a guardar.`
              )
              setSubmitting(false)
              return
            }
          }
          throw err
        }
      }

      const note = await api<ServiceNote>('/service-notes', {
        method: 'POST',
        body: JSON.stringify({
          clientId,
          deviceType: deviceType.trim(),
          brand: brand.trim(),
          model: model.trim() || undefined,
          serialNumber: serialNumber.trim() || undefined,
          defect: defect.trim(),
          notes: notes.trim() || undefined,
          estimatedCost: estimatedCost.trim() !== '' ? Number(estimatedCost) : undefined,
          receivedById: receivedById ?? undefined,
          sendWhatsApp,
          phoneCountry
        })
      })

      if (receivedById) setLastTechnicianId(receivedById)
      setCreated({ note, clientName, clientPhone, sendWhatsApp })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la nota. Intenta de nuevo.')
    } finally {
      setSubmitting(false)
    }
  }

  // Ctrl+Enter (o Cmd+Enter en Mac) guarda desde cualquier campo
  const submitRef = useRef(handleSubmit)
  useEffect(() => {
    submitRef.current = handleSubmit
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        void submitRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function resetForm(): void {
    setClient(null)
    setDeviceType('')
    setBrand('')
    setDefect('')
    setMoreOpen(false)
    setModel('')
    setSerialNumber('')
    setEstimatedCost('')
    setNotes('')
    setSendWhatsApp(true)
    setError('')
    setCreated(null)
    setTimeout(() => clientSearchRef.current?.focus(), 0)
  }

  /* ---------------- salir sin guardar ---------------- */

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasData && !created && currentLocation.pathname !== nextLocation.pathname
  )

  /* ---------------- render ---------------- */

  if (created) {
    return (
      <NoteCreated
        created={created}
        onNew={resetForm}
        onView={() => navigate(`/notes/${created.note.id}`)}
      />
    )
  }

  const brandChips = (suggestions?.brands ?? []).slice(0, QUICK_CHIPS)
  const defectChips = (suggestions?.defects ?? []).slice(0, QUICK_CHIPS)

  return (
    <div className="flex w-full flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-8 pt-6 pb-8">
        {/* 1. Cliente */}
        <Section number={1} title="Cliente" done={clientReady}>
          <ClientPicker
            value={client}
            onChange={setClient}
            searchRef={clientSearchRef}
            onDone={() => setTimeout(() => deviceInputRef.current?.focus(), 0)}
          />
        </Section>

        {/* 2. Equipo */}
        <Section number={2} title="Equipo" done={!!deviceType.trim() && !!brand.trim()}>
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2.5">
              <Label>¿Qué aparato es? *</Label>
              <ChoiceChips
                variant="tile"
                label="Tipo de aparato"
                options={[...DEVICE_TILES, { value: OTHER_TILE, label: 'Otro…', icon: CirclePlus }]}
                value={tileValue}
                onChange={pickDeviceTile}
              />
              <Autocomplete
                aria-label="Tipo de aparato"
                inputRef={deviceInputRef}
                value={deviceType}
                onChange={changeDevice}
                suggestions={deviceNames}
                filter={deviceFilter}
                placeholder="…o escribe el aparato (ej. tele, cel, freidora)"
                onEnter={(value) => {
                  const official = resolveDevice(value)
                  if (official) setDeviceType(official)
                  brandInputRef.current?.focus()
                }}
                newHint={(v) => {
                  const official = resolveDevice(v)
                  return official
                    ? `Se guardará como “${official}”`
                    : `“${v}” se agregará como aparato nuevo`
                }}
              />
            </div>

            <div className="flex flex-col gap-2.5">
              <Label htmlFor="brand-input">Marca *</Label>
              {brandChips.length > 0 && (
                <ChoiceChips
                  label="Marcas más usadas"
                  options={brandChips.map((b) => ({ value: b, label: b }))}
                  value={brand}
                  onChange={(v) => {
                    setBrand(v)
                    setTimeout(() => defectInputRef.current?.focus(), 0)
                  }}
                />
              )}
              <Autocomplete
                id="brand-input"
                inputRef={brandInputRef}
                value={brand}
                onChange={setBrand}
                suggestions={suggestions?.brands ?? []}
                placeholder={brandChips.length > 0 ? '…o escribe la marca' : 'Escribe la marca'}
                onEnter={() => defectInputRef.current?.focus()}
                newHint={(v) => `“${v}” se agregará como marca nueva`}
              />
            </div>
          </div>
        </Section>

        {/* 3. Falla */}
        <Section number={3} title="Falla" done={!!defect.trim()}>
          <div className="flex flex-col gap-2.5">
            <Label htmlFor="defect-input">¿Qué falla tiene? *</Label>
            {defectChips.length > 0 && (
              <ChoiceChips
                label="Fallas más comunes"
                options={defectChips.map((d) => ({ value: d, label: d }))}
                value={defect}
                onChange={(v) => {
                  setDefect(v)
                  setTimeout(() => saveButtonRef.current?.focus(), 0)
                }}
              />
            )}
            <Autocomplete
              id="defect-input"
              inputRef={defectInputRef}
              value={defect}
              onChange={setDefect}
              suggestions={suggestions?.defects ?? []}
              placeholder={defectChips.length > 0 ? '…o describe la falla' : 'Describe la falla'}
              onEnter={() => saveButtonRef.current?.focus()}
              newHint={(v) => `“${v}” se agregará como falla nueva`}
            />
          </div>
        </Section>

        {/* 4. Más datos (opcional) */}
        <section className="rounded-2xl border border-border bg-card">
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((o) => !o)}
            className="flex w-full cursor-pointer items-center gap-3 px-6 py-4 text-left"
          >
            <span className="text-lg font-bold text-foreground">Más datos</span>
            <span className="text-base text-muted-foreground">
              Modelo, serie, costo de revisión y notas (opcional)
            </span>
            <ChevronDown
              className={cn(
                'ml-auto size-6 text-muted-foreground transition-transform',
                moreOpen && 'rotate-180'
              )}
              aria-hidden
            />
          </button>
          {moreOpen && (
            <div className="flex flex-col gap-5 border-t border-border px-6 py-5">
              <div className="grid grid-cols-3 gap-5">
                <Field label="Modelo" htmlFor="model">
                  <Input
                    id="model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Ej. UN50TU7000"
                  />
                </Field>
                <Field label="Número de serie" htmlFor="serial">
                  <Input
                    id="serial"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                  />
                </Field>
                <Field label="Costo de revisión" htmlFor="cost">
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base text-muted-foreground">
                      $
                    </span>
                    <Input
                      id="cost"
                      type="number"
                      min="0"
                      step="1"
                      className="pl-7"
                      value={estimatedCost}
                      onChange={(e) => setEstimatedCost(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                </Field>
              </div>
              <div className="flex flex-col gap-2.5">
                <Label htmlFor="notes">Notas</Label>
                <div className="flex flex-wrap gap-2">
                  {noteChips.map((chip) => {
                    const active = noteParts.some((p) => normalizeText(p) === normalizeText(chip))
                    return (
                      <button
                        key={chip}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleNoteChip(chip)}
                        className={cn(
                          'inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border-2 px-4 text-base font-semibold transition-colors',
                          active
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-border bg-card text-foreground hover:bg-accent'
                        )}
                      >
                        {active ? '✓' : '+'} {chip}
                      </button>
                    )
                  })}
                </div>
                <Input
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Lo que dejó con el equipo, golpes, lo que dijo el cliente…"
                />
              </div>
            </div>
          )}
        </section>

        {/* 5. Quién recibió */}
        <Section number={4} title="¿Quién recibió?" done={!needsTechnician || !!receivedById}>
          {technicians.length > 0 ? (
            <ChoiceChips
              label="Técnico que recibió"
              options={technicians.map((t) => ({ value: t.id, label: t.name }))}
              value={receivedById}
              onChange={setReceivedById}
            />
          ) : (
            <p className="text-base text-muted-foreground">
              No hay técnicos registrados.{' '}
              <Link
                to="/settings"
                className="font-semibold text-primary underline-offset-4 hover:underline"
              >
                Agrégalos en Configuración
              </Link>{' '}
              para saber quién recibió cada equipo.
            </p>
          )}
        </Section>
      </div>

      {/* Barra fija para guardar */}
      <div className="sticky bottom-0 z-20 mt-auto border-t border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-8 py-4">
          {error && (
            <p
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
              role="alert"
            >
              {error}
            </p>
          )}
          <div className="flex items-center gap-5">
            <label className="flex cursor-pointer items-center gap-3 text-base font-semibold whitespace-nowrap text-foreground">
              <Switch checked={sendWhatsApp} onCheckedChange={setSendWhatsApp} />
              <MessageCircle className="size-5 text-success" aria-hidden />
              Avisar al cliente por WhatsApp
            </label>
            <div className="ml-auto flex items-center gap-3">
              <Button
                variant="outline"
                size="lg"
                onClick={() => navigate('/notes')}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button
                ref={saveButtonRef}
                size="lg"
                disabled={!canSubmit}
                onClick={() => void handleSubmit()}
              >
                {submitting ? 'Guardando…' : 'Guardar nota'}
              </Button>
            </div>
          </div>
          <div className="flex min-h-7 items-center gap-4">
            <MissingFields missing={missing} />
            <p className="ml-auto text-sm text-muted-foreground">
              Atajos: <kbd className="font-semibold">Enter</kbd> pasa al siguiente campo ·{' '}
              <kbd className="font-semibold">Ctrl + Enter</kbd> guarda la nota
            </p>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="¿Salir sin guardar?"
        description="La nota que estás llenando se va a perder."
        confirmLabel="Sí, salir sin guardar"
        cancelLabel="Seguir llenando"
        destructive
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ */

function Section({
  number,
  title,
  done,
  children
}: Readonly<{ number: number; title: string; done: boolean; children: ReactNode }>): ReactElement {
  return (
    <section className="rounded-2xl border border-border bg-card px-6 py-5">
      <h2 className="mb-4 flex items-center gap-3 text-lg font-bold text-foreground">
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-full text-base font-bold',
            done ? 'bg-success text-white' : 'bg-secondary text-foreground'
          )}
          aria-hidden
        >
          {done ? '✓' : number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Field({
  label,
  htmlFor,
  children
}: Readonly<{ label: string; htmlFor: string; children: ReactNode }>): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function NoteCreated({
  created,
  onNew,
  onView
}: Readonly<{ created: CreatedNote; onNew: () => void; onView: () => void }>): ReactElement {
  const { note, clientName, clientPhone, sendWhatsApp } = created
  const device = [note.deviceType, note.brand, note.model].filter(Boolean).join(' ')
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="flex w-full max-w-xl flex-col items-center gap-6 rounded-2xl border border-border bg-card px-10 py-10 text-center shadow-sm">
        <CircleCheck className="size-16 text-success" aria-hidden />
        <div>
          <p className="text-xl font-semibold text-foreground">Nota guardada</p>
          <p className="mt-1 text-base text-muted-foreground">Número de ticket</p>
          <p className="font-mono text-6xl font-extrabold tracking-tight text-foreground">
            {note.ticketNumber}
          </p>
        </div>
        <div className="w-full rounded-xl bg-secondary px-5 py-4 text-left text-lg">
          <p className="font-semibold text-foreground">{clientName}</p>
          <p className="text-foreground">{device}</p>
          <p className="text-muted-foreground">Falla: {note.defect}</p>
        </div>
        <p className="flex items-center gap-2 text-base text-muted-foreground">
          <MessageCircle className="size-5" aria-hidden />
          {sendWhatsApp && clientPhone
            ? `Enviando aviso de recibido por WhatsApp a ${formatPhone(clientPhone)}…`
            : 'No se mandó aviso por WhatsApp.'}
        </p>
        <div className="flex w-full flex-col gap-3">
          <Button size="lg" onClick={onNew} autoFocus>
            Hacer otra nota
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" size="lg" onClick={onView}>
              Ver la nota
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link to="/notes">Ir a la lista</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
