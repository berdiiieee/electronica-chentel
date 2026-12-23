import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { Link, useBlocker, useLocation, useNavigate } from 'react-router-dom'
import { CircleCheck, MessageCircle, Plus } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { ClientPicker } from '@/components/common/ClientPicker'
import { existingChoice, type ClientChoice } from '@/components/common/client-choice'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { MissingFields } from '@/components/common/MissingFields'
import { MoneyInput } from '@/components/common/MoneyInput'
import { DeviceCard } from '@/components/notes/DeviceCard'
import {
  emptyItem,
  itemHasData,
  itemMissing,
  useDeviceResolver,
  type DraftItem
} from '@/components/notes/draft-item'
import { PrintLabels } from '@/components/notes/PrintLabels'
import { DETAIL_WIDTH, pageClass } from '@/components/layout/page-layout'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { cleanList, formatMoney, formatPhone, onlyDigits } from '@/lib/format'
import { codeOf, deviceLabel } from '@/lib/notes'
import { getLastTechnicianId, setLastTechnicianId } from '@/lib/preferences'
import { toast } from '@/hooks/use-toast'
import { bottomBarRef } from '@/lib/bottom-bar'
import type {
  Client,
  ClientSearchResult,
  DeviceTypeResponse,
  ServiceNote,
  Technician
} from '@/types'

const MAX_ITEMS = 10
const LETTERS = 'ABCDEFGHIJ'

interface CreatedNote {
  note: ServiceNote
  clientName: string
  clientPhone: string | null
  sendWhatsApp: boolean
}

export default function NoteForm(): ReactElement {
  const navigate = useNavigate()
  const location = useLocation()
  // "Nueva nota para este cliente" (desde su ficha) llega con el cliente ya elegido
  const presetClientId = (location.state as { clientId?: string } | null)?.clientId

  // Catálogos
  const [deviceTypes, setDeviceTypes] = useState<DeviceTypeResponse[]>([])
  const [technicians, setTechnicians] = useState<Technician[]>([])

  // Datos de la nota
  const [client, setClient] = useState<ClientChoice | null>(null)
  const [items, setItems] = useState<DraftItem[]>(() => [emptyItem()])
  const [techniciansError, setTechniciansError] = useState('')
  const [receivedById, setReceivedById] = useState<string | null>(null)
  const [sendWhatsApp, setSendWhatsApp] = useState(true)
  /** Anticipo (casi nunca): se descuenta al entregar */
  const [deposit, setDeposit] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<CreatedNote | null>(null)

  const clientSearchRef = useRef<HTMLInputElement>(null)
  const firstDeviceRef = useRef<HTMLInputElement>(null)
  const newDeviceRef = useRef<HTMLInputElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const resolveDevice = useDeviceResolver(deviceTypes)
  const multi = items.length > 1

  /* ---------------- carga inicial ---------------- */

  const loadTechnicians = useCallback((): void => {
    api<Technician[]>('/technicians')
      .then((list) => {
        setTechnicians(list)
        const last = getLastTechnicianId()
        if (last && list.some((t) => t.id === last)) setReceivedById(last)
        else if (list.length === 1) setReceivedById(list[0].id)
      })
      .catch(() => setTechniciansError('No se pudo cargar la lista de técnicos.'))
  }, [])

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
    loadTechnicians()
    if (presetClientId) {
      api<Client>(`/clients/${presetClientId}`)
        .then((c) => {
          setClient(existingChoice({ ...c, serviceNotes: [] } as ClientSearchResult))
          setTimeout(() => firstDeviceRef.current?.focus(), 0)
        })
        .catch(() => {
          toast({
            title: 'No se pudo cargar el cliente',
            description: 'Búscalo aquí por nombre o teléfono.',
            variant: 'destructive'
          })
          clientSearchRef.current?.focus()
        })
    } else clientSearchRef.current?.focus()
  }, [presetClientId, loadTechnicians])

  /* ---------------- aparatos ---------------- */

  function updateItem(key: string, patch: Partial<DraftItem>): void {
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)))
  }

  function addItem(): void {
    if (items.length >= MAX_ITEMS) return
    // Los que ya están completos se ven en una línea para que no estorben
    setItems((list) => [
      ...list.map((it) => (itemMissing(it).length === 0 ? { ...it, collapsed: true } : it)),
      emptyItem()
    ])
    setTimeout(() => {
      newDeviceRef.current?.focus()
      newDeviceRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 50)
  }

  function removeItem(key: string): void {
    setItems((list) => {
      const next = list.filter((it) => it.key !== key)
      // Con uno solo vuelve a verse como siempre
      return next.length === 1 ? [{ ...next[0], collapsed: false }] : next
    })
  }

  /* ---------------- validación ---------------- */

  const phoneTaken =
    (client?.kind === 'new' && !!client.takenBy) ||
    (client?.kind === 'existing' && client.contact.isNew && !!client.contact.takenBy)
  const contactReady =
    client?.kind !== 'existing' ||
    (onlyDigits(client.contact.phone).length === 10 && !client.contact.takenBy)
  const clientReady =
    (client?.kind === 'existing' && contactReady) ||
    (client?.kind === 'new' &&
      client.name.trim().length > 0 &&
      onlyDigits(client.phone).length === 10 &&
      !phoneTaken)
  const needsTechnician = technicians.length > 0

  const missing: string[] = []
  if (phoneTaken) missing.push('un teléfono que no sea de otro cliente')
  else if (client?.kind === 'existing' && !contactReady) missing.push('el teléfono para avisar')
  else if (!clientReady)
    missing.push(client?.kind === 'new' ? 'nombre y teléfono del cliente' : 'cliente')
  items.forEach((it, i) => {
    const m = itemMissing(it)
    if (m.length === 0) return
    if (multi) missing.push(`aparato ${LETTERS[i]}: ${m.join(', ')}`)
    else missing.push(...m)
  })
  if (needsTechnician && !receivedById) missing.push('quién recibió')
  const depositValue = deposit.trim() === '' ? null : Number(deposit)
  if (depositValue != null && (!Number.isFinite(depositValue) || depositValue < 0))
    missing.push('un anticipo válido')
  const canSubmit = missing.length === 0 && !submitting

  const hasData = !!client || items.some(itemHasData) || deposit.trim() !== ''

  /* ---------------- guardar ---------------- */

  async function handleSubmit(): Promise<void> {
    if (!canSubmit || !client) return
    setSubmitting(true)
    setError('')

    try {
      let clientId: string
      let clientName: string
      let clientPhone: string | null
      let contact: { contactPhone: string; contactCountry: 'mx' | 'us' } | undefined

      if (client.kind === 'existing') {
        clientId = client.client.id
        clientName = client.client.name
        clientPhone = onlyDigits(client.contact.phone)
        contact = {
          contactPhone: clientPhone,
          contactCountry: client.contact.isUS ? 'us' : 'mx'
        }
      } else {
        try {
          const newClient = await api<Client>('/clients', {
            method: 'POST',
            body: JSON.stringify({
              name: client.name.trim(),
              phone: onlyDigits(client.phone),
              phoneCountry: client.isUS ? 'us' : 'mx'
            })
          })
          clientId = newClient.id
          clientName = newClient.name
          clientPhone = newClient.phone
        } catch (err) {
          // El teléfono ya era de otro cliente: lo seleccionamos y pedimos revisar
          if (err instanceof ApiError && err.status === 409) {
            const existing = (err.data as { client?: Client })?.client
            if (existing) {
              setClient(existingChoice({ ...existing, serviceNotes: [] } as ClientSearchResult))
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
          items: items.map((it) => ({
            deviceType: resolveDevice(it.deviceType) ?? it.deviceType.trim(),
            brand: it.brand.trim(),
            model: it.model.trim() || undefined,
            serialNumber: it.serialNumber.trim() || undefined,
            defect: it.defect.trim(),
            notes: it.notes.trim() || undefined,
            accessories: cleanList(it.accessories) || undefined,
            estimatedCost: it.estimatedCost.trim() !== '' ? Number(it.estimatedCost) : undefined
          })),
          receivedById: receivedById ?? undefined,
          deposit: depositValue ? depositValue : undefined,
          sendWhatsApp,
          ...contact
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
    setItems([emptyItem()])
    setDeposit('')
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

  const firstNumber = 2
  const receivedNumber = multi ? 3 : 4

  return (
    <div className="flex w-full flex-1 flex-col">
      <div className={pageClass('detail', 'pb-8')}>
        {/* 1. Cliente */}
        <Section number={1} title="Cliente" done={clientReady}>
          <ClientPicker
            value={client}
            onChange={setClient}
            searchRef={clientSearchRef}
            onDone={() => setTimeout(() => firstDeviceRef.current?.focus(), 0)}
          />
        </Section>

        {/* 2. Aparatos: con uno solo se ve como siempre (Equipo, Falla, Más datos) */}
        {multi && (
          <h2 className="-mb-2 flex items-center gap-3 px-1 text-lg font-bold text-foreground">
            <span
              className={cn(
                'flex size-8 items-center justify-center rounded-full text-base font-bold',
                items.every((it) => itemMissing(it).length === 0)
                  ? 'bg-success text-white'
                  : 'bg-secondary text-foreground'
              )}
              aria-hidden
            >
              {items.every((it) => itemMissing(it).length === 0) ? '✓' : firstNumber}
            </span>
            {items.length} aparatos en esta nota
          </h2>
        )}
        {items.map((it, i) => (
          <DeviceCard
            key={it.key}
            item={it}
            letter={multi ? LETTERS[i] : null}
            deviceTypes={deviceTypes}
            firstNumber={firstNumber}
            onChange={(patch) => updateItem(it.key, patch)}
            onRemove={multi ? () => removeItem(it.key) : undefined}
            onDefectDone={() => saveButtonRef.current?.focus()}
            onDeviceInput={(el) => {
              if (i === 0) firstDeviceRef.current = el
              if (i === items.length - 1) newDeviceRef.current = el
            }}
          />
        ))}
        {items.length < MAX_ITEMS && (
          <button
            type="button"
            onClick={addItem}
            className="flex h-16 cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-input bg-card text-lg font-bold text-foreground transition-colors hover:border-primary hover:bg-primary-soft hover:text-primary"
          >
            <Plus className="size-6" aria-hidden />
            Agregar otro aparato
            <span className="text-base font-medium text-muted-foreground">
              (si el cliente deja más de uno)
            </span>
          </button>
        )}

        {/* 5. Quién recibió */}
        <Section
          number={receivedNumber}
          title="¿Quién recibió?"
          done={!needsTechnician || !!receivedById}
        >
          {technicians.length > 0 ? (
            <ChoiceChips
              label="Técnico que recibió"
              options={technicians.map((t) => ({ value: t.id, label: t.name }))}
              value={receivedById}
              onChange={setReceivedById}
            />
          ) : techniciansError ? (
            <LoadError
              error={techniciansError}
              onRetry={() => {
                setTechniciansError('')
                loadTechnicians()
              }}
            />
          ) : (
            <p className="text-base text-muted-foreground">
              No hay técnicos registrados.{' '}
              <Link
                to="/settings"
                state={{ focus: 'tecnicos' }}
                className="font-semibold text-foreground underline underline-offset-4"
              >
                Agrégalos en Configuración
              </Link>{' '}
              para saber quién recibió cada equipo.
            </p>
          )}
        </Section>

        {/* Anticipo: casi nunca se pide, pero hay quien prefiere dejar algo */}
        <section className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-border bg-card px-6 py-4">
          <label htmlFor="note-deposit" className="text-lg font-bold text-foreground">
            ¿Dejó anticipo?{' '}
            <span className="text-base font-normal text-muted-foreground">Opcional</span>
          </label>
          <div className="w-44">
            <MoneyInput id="note-deposit" value={deposit} onChange={setDeposit} placeholder="0" />
          </div>
          <p className="text-base text-muted-foreground">
            {depositValue
              ? `Se le descuentan ${formatMoney(depositValue)} al entregar.`
              : 'Si deja dinero, se descuenta al entregar.'}
          </p>
        </section>
      </div>

      {/* Barra fija para guardar */}
      <div
        ref={bottomBarRef}
        className="sticky bottom-0 z-20 mt-auto border-t border-border bg-card/95 backdrop-blur"
      >
        <div className={cn('flex w-full flex-col gap-3 px-8 py-4', DETAIL_WIDTH)}>
          {error && <InfoBar tone="error">{error}</InfoBar>}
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

/* ------------------------------------------------------------------ */

function NoteCreated({
  created,
  onNew,
  onView
}: Readonly<{ created: CreatedNote; onNew: () => void; onView: () => void }>): ReactElement {
  const { note, clientName, clientPhone, sendWhatsApp } = created
  const count = note.items.length
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="flex w-full max-w-xl flex-col items-center gap-6 rounded-2xl border border-border bg-card px-10 py-9 text-center shadow-sm">
        <CircleCheck className="size-14 text-success" aria-hidden />
        <div>
          <p className="text-xl font-semibold text-foreground">Nota guardada</p>
          <p className="mt-1 text-base text-muted-foreground">Número de ticket</p>
          <p className="font-mono text-6xl font-extrabold tracking-tight text-foreground">
            {note.ticketNumber}
          </p>
        </div>
        <div className="w-full rounded-xl bg-secondary px-5 py-4 text-left text-lg">
          <p className="font-semibold text-foreground">{clientName}</p>
          {note.items.map((it) => (
            <div key={it.id} className="mt-1 flex gap-3">
              {count > 1 && (
                <span className="shrink-0 font-mono font-bold text-foreground">
                  {codeOf(note, it)}
                </span>
              )}
              <span className="min-w-0">
                <span className="text-foreground">{deviceLabel(it)}</span>
                <span className="text-muted-foreground"> · Falla: {it.defect}</span>
                {it.accessories && (
                  <span className="block text-base text-muted-foreground">
                    Dejó: {it.accessories}
                  </span>
                )}
              </span>
            </div>
          ))}
          {note.deposit != null && Number(note.deposit) > 0 && (
            <p className="mt-2 font-semibold text-foreground">
              Anticipo: {formatMoney(Number(note.deposit))}
            </p>
          )}
        </div>
        <PrintLabels
          noteId={note.id}
          itemIds={null}
          count={count}
          primary
          autoFocus
          className="w-full"
        />
        <p className="flex items-center gap-2 text-base text-muted-foreground">
          <MessageCircle className="size-5" aria-hidden />
          {sendWhatsApp && clientPhone
            ? `Aviso de recibido en camino por WhatsApp a ${formatPhone(clientPhone)}.`
            : 'No se mandó aviso por WhatsApp.'}
        </p>
        <div className="grid w-full grid-cols-3 gap-3">
          <Button variant="outline" size="lg" onClick={onNew}>
            Nueva nota
          </Button>
          <Button variant="outline" size="lg" onClick={onView}>
            Ver la nota
          </Button>
          <Button variant="outline" size="lg" asChild>
            <Link to="/notes">Ir a la lista</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
