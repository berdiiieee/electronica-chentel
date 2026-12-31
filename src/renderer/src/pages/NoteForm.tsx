import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { Link, useBlocker, useLocation, useNavigate } from 'react-router-dom'
import { CircleCheck, MessageCircle, Plus } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { Kbd } from '@/components/common/Kbd'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { MissingFields } from '@/components/common/MissingFields'
import { MoneyInput } from '@/components/common/MoneyInput'
import { ClientFields } from '@/components/notes/ClientFields'
import { DeviceCard } from '@/components/notes/DeviceCard'
import { useDeviceTypes } from '@/components/notes/device-lists'
import {
  emptyItem,
  firstMissingField,
  itemFieldId,
  itemMissing,
  type DraftItem
} from '@/components/notes/draft-item'
import { PrintLabels } from '@/components/notes/PrintLabels'
import { useNoteClient } from '@/components/notes/use-note-client'
import { DETAIL_WIDTH, pageClass } from '@/components/layout/page-layout'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { focusChoice, focusField } from '@/lib/focus'
import { GO_BACK } from '@/lib/list-place'
import { cleanList, formatMoney, formatPhone } from '@/lib/format'
import {
  chooseClient,
  clientPayload,
  clientReady,
  EMPTY_CLIENT,
  missingClient,
  phoneChecked,
  phoneSettled,
  type ClientRecord
} from '@/lib/note-client'
import {
  draftHasData,
  draftTime,
  readNoteDraft,
  saveNoteDraft,
  type NoteDraft
} from '@/lib/note-draft'
import { codeOf, deviceLabel } from '@/lib/notes'
import { getAutoLabel, getLastTechnicianId, setLastTechnicianId } from '@/lib/preferences'
import { printNoteLabels } from '@/lib/print-labels'
import { usePrintKey } from '@/lib/shortcuts'
import { toast } from '@/hooks/use-toast'
import { bottomBarRef } from '@/lib/bottom-bar'
import type { ServiceNote, Technician } from '@/types'

const MAX_ITEMS = 10
const LETTERS = 'ABCDEFGHIJ'
/** Ids en la pantalla, para llevar el cursor */
const RECEIVED = 'note-received'
const DEPOSIT = 'note-deposit'
const NO_RECEIVER = 'quién recibió'

interface CreatedNote {
  note: ServiceNote
  sendWhatsApp: boolean
  /** Su etiqueta se mandó sola a la impresora */
  printed: boolean
  /** Visita a esta pantalla en la que se guardó: con "Nueva nota" (menú o F2) empieza otra */
  visit: string
}

export default function NoteForm(): ReactElement {
  const navigate = useNavigate()
  const location = useLocation()
  // "Nueva nota para este cliente" (desde su ficha) llega con el cliente ya elegido
  const presetClientId = (location.state as { clientId?: string } | null)?.clientId

  // Catálogos
  const deviceTypes = useDeviceTypes()
  const [technicians, setTechnicians] = useState<Technician[]>([])

  // Datos de la nota
  const clientForm = useNoteClient()
  const { state: client, set: setClient } = clientForm
  const [items, setItems] = useState<DraftItem[]>(() => [emptyItem()])
  const [techniciansError, setTechniciansError] = useState('')
  const [receivedById, setReceivedById] = useState<string | null>(null)
  const [sendWhatsApp, setSendWhatsApp] = useState(true)
  /** Anticipo (casi nunca): se descuenta al entregar */
  const [deposit, setDeposit] = useState('')

  /** La que se quedó a medias la otra vez: se ofrece hasta que se decida qué hacer con ella */
  const [offer, setOffer] = useState(() => readNoteDraft())

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [lastCreated, setCreated] = useState<CreatedNote | null>(null)
  const created = lastCreated?.visit === location.key ? lastCreated : null

  const clientNameRef = useRef<HTMLInputElement>(null)
  const clientPhoneRef = useRef<HTMLInputElement>(null)
  const firstDeviceRef = useRef<HTMLInputElement>(null)
  const newDeviceRef = useRef<HTMLInputElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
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
    loadTechnicians()
    if (presetClientId) {
      api<ClientRecord>(`/clients/${presetClientId}`)
        .then((c) => {
          const chosen = chooseClient(EMPTY_CLIENT, c)
          setClient(chosen)
          // Si a su ficha le falta algo del programa anterior, primero eso
          const next = !phoneSettled(chosen)
            ? clientPhoneRef
            : clientReady(chosen)
              ? firstDeviceRef
              : clientNameRef
          next.current?.focus()
        })
        .catch(() => {
          toast({
            title: 'No se pudo cargar el cliente',
            description: 'Escribe su nombre o su teléfono para encontrarlo.',
            variant: 'destructive'
          })
          clientNameRef.current?.focus()
        })
    }
  }, [presetClientId, loadTechnicians, setClient])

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

  const needsTechnician = technicians.length > 0

  const missing: string[] = []
  const missingInClient = missingClient(client)
  if (missingInClient) missing.push(missingInClient)
  items.forEach((it, i) => {
    const m = itemMissing(it)
    if (m.length === 0) return
    if (multi) missing.push(`aparato ${LETTERS[i]}: ${m.join(', ')}`)
    else missing.push(...m)
  })
  if (needsTechnician && !receivedById) missing.push(NO_RECEIVER)
  const depositValue = deposit.trim() === '' ? null : Number(deposit)
  const badDeposit = depositValue != null && (!Number.isFinite(depositValue) || depositValue < 0)
  if (badDeposit) missing.push('un anticipo válido')
  const canSubmit = missing.length === 0 && !submitting

  const hasData = draftHasData({ client, items, deposit })

  /* ---------------- borrador ---------------- */

  // Guardado: lo que se está llenando; si no hay nada, la que se ofrece arriba
  useEffect(() => {
    const timer = setTimeout(
      () =>
        saveNoteDraft(
          hasData
            ? { savedAt: Date.now(), client, items, deposit, sendWhatsApp, receivedById }
            : offer
        ),
      400
    )
    return () => clearTimeout(timer)
  }, [hasData, client, items, deposit, sendWhatsApp, receivedById, offer])

  function resumeDraft(draft: NoteDraft): void {
    setClient(draft.client)
    setItems(draft.items)
    setDeposit(draft.deposit)
    setSendWhatsApp(draft.sendWhatsApp)
    if (technicians.some((t) => t.id === draft.receivedById)) setReceivedById(draft.receivedById)
    setOffer(null)
    setTimeout(() => goToMissing(draft.client, draft.items), 50)
    // Mientras tanto pudieron cambiar su ficha, o juntarla con otra
    const id = draft.client.client?.id
    if (!id) return
    api<ClientRecord>(`/clients/${id}`)
      .then((c) => setClient((s) => (s.client?.id === id ? { ...s, client: c } : s)))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 404)
          setClient((s) => (s.client?.id === id ? { ...s, client: null, checked: null } : s))
      })
  }

  /* ---------------- a dónde sigue el cursor ---------------- */

  function focusItem(item: DraftItem): void {
    const field = firstMissingField(item) ?? 'device'
    if (!item.collapsed) {
      focusField(itemFieldId(item, field))
      return
    }
    updateItem(item.key, { collapsed: false })
    setTimeout(() => focusField(itemFieldId(item, field)), 0)
  }

  /** Lo primero que falta, de arriba a abajo (F9 y al terminar); si no falta nada, "Guardar" */
  function goToMissing(forClient = client, list = items): void {
    const item = list.find((it) => itemMissing(it).length > 0)
    if (missingClient(forClient)) {
      const ref = forClient.name.trim() === '' ? clientNameRef : clientPhoneRef
      ref.current?.focus()
    } else if (item) focusItem(item)
    else if (needsTechnician && !receivedById) focusChoice(RECEIVED)
    else if (badDeposit) focusField(DEPOSIT)
    else saveButtonRef.current?.focus()
  }

  /** Terminó un aparato: sigue el próximo que esté a medias y luego quién recibió */
  function afterItem(index: number): void {
    const next = items.slice(index + 1).find((it) => itemMissing(it).length > 0)
    if (next) focusItem(next)
    // Con un solo técnico no hay nada que elegir
    else if (technicians.length > 1 || (needsTechnician && !receivedById)) focusChoice(RECEIVED)
    else goToMissing()
  }

  /* ---------------- guardar ---------------- */

  function clearForm(): void {
    setClient(EMPTY_CLIENT)
    setItems([emptyItem()])
    setDeposit('')
    setSendWhatsApp(true)
    setError('')
  }

  async function handleSubmit(): Promise<void> {
    if (!canSubmit) return
    setSubmitting(true)
    setError('')

    try {
      // Si el cliente es nuevo se registra junto con la nota: todo o nada
      const note = await api<ServiceNote>('/service-notes', {
        method: 'POST',
        body: JSON.stringify({
          ...clientPayload(client),
          items: items.map((it) => ({
            deviceType: deviceTypes.resolve(it.deviceType) ?? it.deviceType.trim(),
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
          sendWhatsApp: sendWhatsApp && !client.noPhone
        })
      })
      if (receivedById) setLastTechnicianId(receivedById)
      const copies = getAutoLabel()
      setCreated({
        note,
        sendWhatsApp: sendWhatsApp && !client.noPhone,
        printed: copies > 0,
        visit: location.key
      })
      // Sin esperar a la impresora. Si no sale, el botón vuelve a ser "Imprimir etiqueta"
      if (copies > 0)
        void printNoteLabels(note.id, null, note.items.length, copies).then((ok) => {
          if (!ok) setCreated((c) => (c?.note.id === note.id ? { ...c, printed: false } : c))
        })
      // Vacía desde ya: otro F9 no debe guardar la misma nota dos veces
      clearForm()
      saveNoteDraft(offer)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la nota. Intenta de nuevo.')
      await showPhoneOwner(err)
    } finally {
      setSubmitting(false)
    }
  }

  /**
   * El teléfono resultó ser de otro cliente y aquí no se alcanzó a avisar (se guardó muy rápido, o
   * lo acaban de registrar en la otra PC): sale el aviso para decidir, y se vuelve a guardar.
   */
  async function showPhoneOwner(err: unknown): Promise<void> {
    if (!(err instanceof ApiError) || err.status !== 409) return
    const id = (err.data as { client?: { id: string } } | null)?.client?.id
    if (!id) return
    const owner = await api<ClientRecord>(`/clients/${id}`).catch(() => null)
    if (!owner) return
    setClient((c) => phoneChecked(c, client.phone, owner))
    setError(`${err.message}. Revisa el aviso de arriba y vuelve a guardar.`)
    // El aviso sale debajo de los campos: ya dibujado, la pantalla se mueve hasta verlo completo
    setTimeout(() => {
      const section = clientNameRef.current?.closest('section')
      section?.scrollIntoView({ block: 'end', behavior: 'smooth' })
    }, 50)
  }

  // Todavía no hay etiqueta: se dice cuándo sale, en vez de no hacer nada
  usePrintKey(() =>
    toast({
      title: 'Primero guarda la nota',
      description: 'Al guardarla sale su etiqueta, lista para imprimir.',
      variant: 'info'
    })
  )

  /* ---------------- salir sin guardar ---------------- */

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasData && currentLocation.pathname !== nextLocation.pathname
  )

  /* ---------------- render ---------------- */

  if (created) {
    return (
      <NoteCreated
        created={created}
        onNew={() => setCreated(null)}
        onView={() => navigate(`/notes/${created.note.id}`)}
      />
    )
  }

  const firstNumber = 2
  const receivedNumber = multi ? 3 : 4

  return (
    <div className="flex w-full flex-1 flex-col">
      <div className={pageClass('detail', 'pb-8')}>
        {offer && !hasData && (
          <InfoBar
            title={`Tienes una nota sin terminar ${draftTime(offer.savedAt)}`}
            action={
              <div className="flex shrink-0 gap-2">
                <Button variant="outline" onClick={() => setOffer(null)}>
                  Empezar de nuevo
                </Button>
                <Button onClick={() => resumeDraft(offer)}>Seguir</Button>
              </div>
            }
          >
            {[offer.client.name.trim(), ...offer.items.map((it) => it.deviceType.trim())]
              .filter(Boolean)
              .join(' · ')}
          </InfoBar>
        )}
        {/* 1. Cliente */}
        <Section number={1} title="Cliente" done={clientReady(client)}>
          <ClientFields
            form={clientForm}
            nameRef={clientNameRef}
            phoneRef={clientPhoneRef}
            onDone={() => firstDeviceRef.current?.focus()}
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
            onDone={() => afterItem(i)}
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
              id={RECEIVED}
              label="Técnico que recibió"
              options={technicians.map((t) => ({ value: t.id, label: t.name }))}
              value={receivedById}
              onChange={(id) => {
                setReceivedById(id)
                // Era lo último: a "Guardar", que apenas se prende con esto. Si falta algo más, el
                // cursor no brinca: pudo elegirse con el mouse antes que lo demás
                if (missing.every((m) => m === NO_RECEIVER))
                  setTimeout(() => saveButtonRef.current?.focus(), 0)
              }}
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
          <label htmlFor={DEPOSIT} className="text-lg font-bold text-foreground">
            ¿Dejó anticipo?{' '}
            <span className="text-base font-normal text-muted-foreground">Opcional</span>
          </label>
          <div
            className="w-44"
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return
              e.preventDefault()
              goToMissing()
            }}
          >
            <MoneyInput id={DEPOSIT} value={deposit} onChange={setDeposit} placeholder="0" />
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
        <div className={cn('flex w-full flex-col gap-3 px-8 py-4 short:py-2.5', DETAIL_WIDTH)}>
          {error && <InfoBar tone="error">{error}</InfoBar>}
          {/* En dos renglones; en pantallas bajitas, en uno para dejarle lugar a la nota */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 short:flex-nowrap">
            <label className="flex cursor-pointer items-center gap-3 text-base font-semibold whitespace-nowrap text-foreground">
              <Switch
                checked={sendWhatsApp && !client.noPhone}
                disabled={client.noPhone}
                onCheckedChange={setSendWhatsApp}
              />
              <MessageCircle className="size-5 text-success" aria-hidden />
              {client.noPhone ? (
                'Sin teléfono: no se avisa por WhatsApp'
              ) : (
                <span>
                  Avisar <span className="short:hidden">al cliente </span>por WhatsApp
                </span>
              )}
            </label>
            <div className="ml-auto flex shrink-0 items-center gap-3 short:order-last">
              <Button
                variant="outline"
                size="lg"
                onClick={() => navigate('/notes', { state: GO_BACK })}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button
                ref={saveButtonRef}
                data-main-key
                size="lg"
                disabled={!canSubmit}
                onClick={() => void handleSubmit()}
              >
                {submitting ? 'Guardando…' : 'Guardar nota'}
              </Button>
            </div>
            <div className="flex min-h-7 w-full items-center gap-4 short:w-auto short:min-w-0 short:flex-1">
              <MissingFields
                missing={missing}
                onGo={() => goToMissing()}
                className="short:text-sm short:leading-snug"
              />
              <p className="ml-auto text-sm text-muted-foreground short:hidden">
                <Kbd>Enter</Kbd> pasa al siguiente campo
              </p>
            </div>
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
        onConfirm={() => {
          saveNoteDraft(offer)
          blocker.proceed?.()
        }}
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
  const { note, sendWhatsApp, printed } = created
  const phone = note.contactPhone ?? note.client?.phone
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
          <p className="font-semibold text-foreground">{note.clientName ?? note.client?.name}</p>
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
          primary={!printed}
          autoFocus={!printed}
          again={printed}
          className="w-full"
        />
        <p className="flex items-center gap-2 text-base text-muted-foreground">
          <MessageCircle className="size-5" aria-hidden />
          {sendWhatsApp && phone
            ? `Aviso de recibido en camino por WhatsApp a ${formatPhone(phone)}.`
            : 'No se mandó aviso por WhatsApp.'}
        </p>
        <div className="grid w-full grid-cols-3 gap-3">
          <Button
            variant={printed ? 'default' : 'outline'}
            data-main-key={printed || undefined}
            size="lg"
            // Ya salió: otro Enter no debe sacar otra etiqueta
            autoFocus={printed}
            onClick={onNew}
          >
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
