import { useEffect, useId, useRef, useState, type ReactElement, type Ref } from 'react'
import { ArrowLeft, CircleCheck, Plus, Search, UserPlus, UserRound } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { formatDate, formatPhone, onlyDigits } from '@/lib/format'
import { matchRank, searchWords } from '@/lib/match'
import type { ClientSearchPage, ClientSearchResult, NotePage, ServiceNote } from '@/types'
import { Link } from 'react-router-dom'
import { InfoBar } from '@/components/common/InfoBar'
import { OptionList } from '@/components/common/OptionList'
import { StatusBadge } from '@/components/common/StatusBadge'
import {
  clientPhones,
  existingChoice,
  type ClientChoice,
  type ContactChoice
} from './client-choice'

export type { ClientChoice, ContactChoice } from './client-choice'
import { daysLabel, daysSince, deviceLabel, joinEs } from '@/lib/notes'

interface ClientPickerProps {
  value: ClientChoice | null
  onChange: (value: ClientChoice | null) => void
  /** Se llama cuando el cliente quedó listo (para pasar al siguiente paso) */
  onDone?: () => void
  searchRef?: Ref<HTMLInputElement>
}

function lastDeviceText(c: ClientSearchResult): string | null {
  const n = c.serviceNotes?.[0]
  if (!n) return null
  const device = joinEs(n.items.map((i) => deviceLabel(i)).filter(Boolean))
  return `${device} · ${n.ticketNumber} · ${formatDate(n.date)}`
}

/**
 * Un solo buscador por nombre o teléfono. Si el cliente no existe, se registra
 * ahí mismo. Nunca se elige un cliente "porque se llama igual": siempre es una
 * decisión explícita del usuario.
 */
export function ClientPicker({
  value,
  onChange,
  onDone,
  searchRef
}: Readonly<ClientPickerProps>): ReactElement {
  if (value?.kind === 'existing') {
    return (
      <SelectedClientCard
        client={value.client}
        contact={value.contact}
        onContact={(contact) => onChange({ ...value, contact })}
        onChangeClient={() => onChange(null)}
      />
    )
  }
  if (value?.kind === 'new') {
    return (
      <NewClientForm
        draft={value}
        onChange={onChange}
        onDone={onDone}
        onBack={() => onChange(null)}
      />
    )
  }
  return <ClientSearch onChange={onChange} onDone={onDone} searchRef={searchRef} />
}

/* ------------------------------------------------------------------ */

/** Con más de estos ya no se ven todos de un vistazo: se dice cuántos son y cómo encontrarlo */
const MANY = 4

function ClientSearch({
  onChange,
  onDone,
  searchRef
}: Readonly<{
  onChange: (v: ClientChoice) => void
  onDone?: () => void
  searchRef?: Ref<HTMLInputElement>
}>): ReactElement {
  const listId = useId()
  const [query, setQuery] = useState('')
  // Último resultado recibido, junto con el texto que se buscó
  const [searched, setSearched] = useState<(ClientSearchPage & { q: string }) | null>(null)
  const [error, setError] = useState('')
  const [highlight, setHighlight] = useState(0)

  const trimmed = query.trim()
  const active = trimmed.length >= 2
  // Mientras llega la búsqueda nueva se siguen mostrando los resultados anteriores
  const results = active ? (searched?.clients ?? []) : []
  const total = active ? (searched?.total ?? 0) : 0
  const loading = active && searched?.q !== trimmed

  useEffect(() => {
    if (trimmed.length < 2) return
    // Una respuesta atrasada de lo que se escribió antes ya no cuenta
    let current = true
    const timer = setTimeout(() => {
      api<ClientSearchPage>(`/clients/search?q=${encodeURIComponent(trimmed)}`)
        .then((page) => {
          if (!current) return
          setSearched({ q: trimmed, ...page })
          setError('')
        })
        .catch((err) => {
          if (!current) return
          setSearched({ q: trimmed, total: 0, clients: [] })
          setError(err instanceof Error ? err.message : 'Error al buscar')
        })
    }, 250)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [trimmed])

  // La última opción siempre es "Cliente nuevo"
  const optionCount = results.length + (trimmed ? 1 : 0)

  function startNew(): void {
    const digits = onlyDigits(trimmed)
    // Si escribió casi puros números, es un teléfono; si no, es el nombre
    const looksLikePhone =
      digits.length >= 7 && digits.length >= trimmed.replace(/\s/g, '').length - 2
    onChange({
      kind: 'new',
      name: looksLikePhone ? '' : trimmed,
      phone: looksLikePhone ? digits.slice(0, 10) : '',
      isUS: false
    })
  }

  function pick(index: number): void {
    if (index < results.length) {
      onChange(existingChoice(results[index]))
      onDone?.()
    } else if (trimmed) {
      startNew()
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (optionCount === 0) return
      // Da la vuelta: con ↑ desde el primero se llega directo a "Registrar cliente nuevo"
      const step = e.key === 'ArrowDown' ? 1 : -1
      setHighlight((h) => (h + step + optionCount) % optionCount)
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (optionCount > 0 && !loading) pick(highlight)
    }
  }

  const showList = active

  return (
    // Mientras se busca, la lista sale encima de la barra "Guardar nota", como las demás
    <div className="group relative flex flex-col gap-2 focus-within:z-30">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          ref={searchRef}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList ? `${listId}-${highlight}` : undefined}
          aria-label="Buscar cliente por nombre o teléfono"
          className="h-12 pl-11 text-lg"
          placeholder="Escribe el nombre o el teléfono del cliente…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setHighlight(0)
          }}
          onKeyDown={handleKeyDown}
        />
      </div>

      {error && <p className="text-base text-destructive">{error}</p>}

      {showList && (
        <div
          ref={fitToWindow}
          id={listId}
          role="listbox"
          aria-label="Clientes"
          // El campo no pierde el cursor al usar la barra de scroll de la lista
          onMouseDown={(e) => e.preventDefault()}
          className="flex flex-col overflow-hidden rounded-xl border border-border bg-card group-focus-within:shadow-lg"
        >
          {loading && results.length === 0 && (
            <p className="px-4 py-3 text-base text-muted-foreground">Buscando…</p>
          )}
          {/* Con muchos, la lista se mueve por dentro: lo de abajo siempre queda a la vista */}
          <OptionList
            id={listId}
            options={results}
            optionKey={(c) => c.id}
            renderOption={(c) => <ClientOption client={c} query={trimmed} />}
            highlight={highlight}
            onHighlight={setHighlight}
            onChoose={(_, i) => pick(i)}
            className="max-h-96 min-h-0"
            rowClassName="gap-3 border-border px-4 py-2.5 not-last:border-b"
          />
          {!loading && results.length === 0 && (
            <p className="px-4 py-3 text-base text-muted-foreground">
              No hay ningún cliente con “{trimmed}”.
            </p>
          )}
          {total > MANY && (
            <p className="shrink-0 border-t border-border bg-secondary px-4 py-2 text-base text-muted-foreground">
              <strong className="font-semibold text-foreground">
                {total.toLocaleString('es-MX')} clientes
              </strong>{' '}
              con “{searched?.q}”. {howToNarrow(trimmed)}
            </p>
          )}
          <button
            type="button"
            role="option"
            id={`${listId}-${results.length}`}
            aria-selected={highlight === results.length}
            onMouseEnter={() => setHighlight(results.length)}
            onClick={startNew}
            className={cn(
              'flex w-full shrink-0 cursor-pointer items-center gap-3 border-t border-border px-4 py-3 text-left text-lg font-semibold text-foreground',
              highlight === results.length ? 'bg-primary-soft' : 'hover:bg-accent'
            )}
          >
            <UserPlus className="size-5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">Registrar cliente nuevo: “{trimmed}”</span>
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Ref de la lista de clientes: llega hasta la orilla de la ventana y lo que no cabe se ve con su
 * scroll. Así "Registrar cliente nuevo" queda a la vista con cualquier tamaño de letra.
 */
function fitToWindow(list: HTMLDivElement | null): (() => void) | undefined {
  const page = list?.closest('main')
  if (!list || !page) return
  const fit = (): void => {
    const room = page.getBoundingClientRect().bottom - list.getBoundingClientRect().top
    list.style.maxHeight = `max(12rem, ${Math.floor(room)}px - 0.75rem)`
  }
  // También avisa al empezar, y si sale o se quita un aviso de arriba
  const size = new ResizeObserver(fit)
  size.observe(page)
  return () => size.disconnect()
}

/** Qué más escribir para encontrarlo entre muchos */
function howToNarrow(query: string): string {
  return /^[\d\s()+.-]+$/.test(query)
    ? 'Escribe más números, o el nombre.'
    : 'Escribe también el apellido o parte del teléfono.'
}

/** Un cliente de la lista, con lo que ayuda a distinguirlo de los que se llaman igual. */
function ClientOption({
  client: c,
  query
}: Readonly<{ client: ClientSearchResult; query: string }>): ReactElement {
  const last = lastDeviceText(c)
  const phones = clientPhones(c)
  // Si salió por otro de sus nombres o de sus números se enseña ese: si no, parece un error
  const names = searchWords(query).filter((w) => !/^\d+$/.test(w))
  const alias =
    matchRank(c.name, names) === null
      ? c.otherNames?.split('\n').find((n) => matchRank(n, names) !== null)
      : undefined
  const digits = onlyDigits(query)
  const phone = phones.find((p) => digits.length >= 3 && p.phone.includes(digits)) ?? phones[0]

  return (
    <>
      <UserRound className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-semibold">
          {c.name}
          {alias && (
            <span className="text-base font-normal text-muted-foreground"> · También: {alias}</span>
          )}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {last ? `Último equipo: ${last}` : 'Todavía sin notas'}
        </span>
      </span>
      <span className="shrink-0 text-right font-mono text-base">
        {formatPhone(phone?.phone)}
        {phones.length > 1 && (
          <span className="block font-sans text-sm text-muted-foreground">
            y {phones.length - 1} número{phones.length === 2 ? '' : 's'} más
          </span>
        )}
      </span>
    </>
  )
}

/* ------------------------------------------------------------------ */

function SelectedClientCard({
  client,
  contact,
  onContact,
  onChangeClient
}: Readonly<{
  client: ClientSearchResult
  contact: ContactChoice
  onContact: (c: ContactChoice) => void
  onChangeClient: () => void
}>): ReactElement {
  const last = lastDeviceText(client)
  return (
    <div className="flex flex-col gap-4 rounded-xl border-2 border-success/40 bg-emerald-50/60 px-5 py-4">
      <div className="flex items-center gap-4">
        <CircleCheck className="size-7 shrink-0 text-success" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xl font-bold text-foreground">{client.name}</p>
          {last && <p className="mt-0.5 text-base text-muted-foreground">Último equipo: {last}</p>}
        </div>
        <Button variant="outline" onClick={onChangeClient}>
          Cambiar cliente
        </Button>
      </div>
      <PhoneChooser client={client} value={contact} onChange={onContact} />
      <AlreadyInShop clientId={client.id} />
    </div>
  )
}

/** Los demás se ven en su ficha: con todos, el aviso tapaba la nota que se está haciendo */
const SHOWN_IN_SHOP = 5

/**
 * "Ya tiene equipos aquí": muchas veces el cliente viene a recoger, no a dejar. Así no
 * se hace una nota de más (y se ve si alguno ya está listo para entregar).
 */
function AlreadyInShop({ clientId }: Readonly<{ clientId: string }>): ReactElement | null {
  const [notes, setNotes] = useState<ServiceNote[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    api<NotePage>(`/service-notes?clientId=${encodeURIComponent(clientId)}&limit=50`)
      .then((page) => {
        if (!alive) return
        setNotes(page.notes.filter((n) => n.status === 'pending' || n.status === 'completed'))
        setFailed(false)
      })
      .catch(() => {
        if (!alive) return
        setNotes([])
        setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [clientId])
  if (failed)
    return <InfoBar>No se pudo revisar si ya tiene equipos aquí: míralo en sus notas.</InfoBar>
  if (notes.length === 0) return null
  const items = notes.flatMap((n) =>
    n.items
      .filter((i) => i.status === 'pending' || i.status === 'completed')
      .map((i) => ({ note: n, item: i }))
  )
  const ready = items.filter((x) => x.item.status === 'completed').length
  return (
    <InfoBar
      tone="warning"
      title={`Ya tiene ${items.length === 1 ? '1 equipo' : `${items.length} equipos`} aquí${
        ready > 0 ? ` (${ready === 1 ? '1 listo' : `${ready} listos`} para entregar)` : ''
      }. ¿Viene a recoger?`}
      details={
        <ul className="flex flex-col gap-1.5">
          {items.slice(0, SHOWN_IN_SHOP).map(({ note, item }) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
              <span className="font-mono font-bold">
                {note.items.length > 1 ? `${note.ticketNumber}-${item.letter}` : note.ticketNumber}
              </span>
              <span className="min-w-0 truncate">{deviceLabel(item) || 'Aparato'}</span>
              <StatusBadge status={item.status} />
              <span className="text-muted-foreground">{daysLabel(daysSince(note.date))}</span>
              <Link
                to={`/notes/${note.id}`}
                className="ml-auto font-semibold text-foreground underline underline-offset-4"
              >
                Abrir nota
              </Link>
            </li>
          ))}
          {items.length > SHOWN_IN_SHOP && (
            <li className="text-base">
              <Link
                to={`/clients/${clientId}`}
                className="font-semibold text-foreground underline underline-offset-4"
              >
                Ver los {items.length} en su ficha
              </Link>
            </li>
          )}
        </ul>
      }
    />
  )
}

/**
 * "Teléfono para avisar": los números del cliente para elegir uno, o "Otro número"
 * (si no es de otro cliente, se le agrega a este al guardar la nota).
 */
export function PhoneChooser({
  client,
  value,
  onChange
}: Readonly<{
  client: { id: string; name: string } & Parameters<typeof clientPhones>[0]
  value: ContactChoice
  onChange: (c: ContactChoice) => void
}>): ReactElement {
  const phones = clientPhones(client)
  const inputRef = useRef<HTMLInputElement>(null)
  const digits = onlyDigits(value.isNew ? value.phone : '')
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    valueRef.current = value
    onChangeRef.current = onChange
  })

  // Con 10 dígitos, revisar si ese número ya es de alguien
  useEffect(() => {
    if (digits.length !== 10) return
    let cancelled = false
    api<ClientSearchResult[]>(`/clients?q=${digits}`)
      .then((list) => {
        if (cancelled) return
        const owner = list.find((c) => clientPhones(c).some((p) => onlyDigits(p.phone) === digits))
        if (owner?.id === client.id) {
          // Ya era suyo: se elige ese
          onChangeRef.current({ phone: digits, isUS: valueRef.current.isUS, isNew: false })
        } else {
          onChangeRef.current({ ...valueRef.current, takenBy: owner?.name ?? null })
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [digits, client.id])

  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-semibold text-foreground">Teléfono para avisar por WhatsApp</p>
      <div role="radiogroup" aria-label="Teléfono para avisar" className="flex flex-wrap gap-2">
        {phones.map((p) => {
          const selected = !value.isNew && value.phone === p.phone
          return (
            <button
              key={p.phone}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange({ phone: p.phone, isUS: p.isUS, isNew: false })}
              className={cn(
                'flex h-11 cursor-pointer items-center gap-2 rounded-lg border-2 px-4 font-mono text-lg transition-colors',
                selected
                  ? 'border-primary bg-primary font-bold text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-accent'
              )}
            >
              {selected && <CircleCheck className="size-5" aria-hidden />}
              {formatPhone(p.phone)}
              {p.isUS && <span className="font-sans text-sm">(+1)</span>}
            </button>
          )
        })}
        <button
          type="button"
          role="radio"
          aria-checked={value.isNew}
          onClick={() => {
            onChange({ phone: '', isUS: false, isNew: true })
            setTimeout(() => inputRef.current?.focus(), 0)
          }}
          className={cn(
            'flex h-11 cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed px-4 text-base font-semibold transition-colors',
            value.isNew
              ? 'border-primary border-solid bg-primary text-primary-foreground'
              : 'border-input bg-card text-foreground hover:bg-accent'
          )}
        >
          <Plus className="size-5" aria-hidden />
          Otro número
        </button>
      </div>

      {value.isNew && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <Label htmlFor="contact-new-phone">Número nuevo (10 dígitos)</Label>
          <div className="flex flex-wrap items-center gap-4">
            <Input
              id="contact-new-phone"
              ref={inputRef}
              inputMode="numeric"
              className="w-56 font-mono text-lg"
              value={digits.length === 10 ? formatPhone(digits) : digits}
              placeholder="867 123 4567"
              onChange={(e) =>
                onChange({
                  ...value,
                  phone: onlyDigits(e.target.value).slice(0, 10),
                  takenBy: null
                })
              }
            />
            <label className="flex cursor-pointer items-center gap-2.5 text-base text-foreground">
              <Checkbox
                checked={value.isUS}
                onCheckedChange={(v) => onChange({ ...value, isUS: v === true })}
              />
              Es de Estados Unidos (+1)
            </label>
          </div>
          <p
            className={cn(
              'text-sm font-medium',
              digits.length === 10 ? 'text-success' : 'text-muted-foreground'
            )}
          >
            {digits.length === 10
              ? `✓ Se guarda como otro número de ${client.name.split(' ')[0]}`
              : phoneHint(digits.length)}
          </p>
          {value.takenBy && (
            <InfoBar tone="warning">
              Ese número ya es de <strong>{value.takenBy}</strong>. Elige otro o cambia de cliente.
            </InfoBar>
          )}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function phoneHint(length: number): string {
  if (length === 10) return '✓ Teléfono completo'
  if (length === 0) return 'Escribe los 10 dígitos, sin lada de país'
  const missing = 10 - length
  return `Faltan ${missing} dígito${missing === 1 ? '' : 's'}`
}

function NewClientForm({
  draft,
  onChange,
  onDone,
  onBack
}: Readonly<{
  draft: Extract<ClientChoice, { kind: 'new' }>
  onChange: (v: ClientChoice) => void
  onDone?: () => void
  onBack: () => void
}>): ReactElement {
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  // Cliente que ya tiene ese teléfono (si lo hay), junto con el número revisado
  const [phoneOwner, setPhoneOwner] = useState<{
    digits: string
    client: ClientSearchResult | null
  } | null>(null)

  const digits = onlyDigits(draft.phone)
  const existing = phoneOwner?.digits === digits ? phoneOwner.client : null
  const draftRef = useRef(draft)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    draftRef.current = draft
    onChangeRef.current = onChange
  })
  const missingDigits = 10 - digits.length

  // Al abrir, poner el cursor en el dato que falta
  useEffect(() => {
    if (!draft.name) nameRef.current?.focus()
    else phoneRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Con 10 dígitos, revisar si ese teléfono ya es de alguien
  useEffect(() => {
    if (digits.length !== 10) return
    let cancelled = false
    api<ClientSearchResult[]>(`/clients?withLastNote=true&q=${digits}`)
      .then((list) => {
        if (cancelled) return
        const owner =
          list.find((c) => clientPhones(c).some((p) => onlyDigits(p.phone) === digits)) ?? null
        setPhoneOwner({ digits, client: owner })
        // Avisar a la pantalla para que no marque al cliente como listo
        onChangeRef.current({ ...draftRef.current, takenBy: owner?.name ?? null })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [digits])

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-lg font-bold text-foreground">
          <UserPlus className="size-5" aria-hidden />
          Cliente nuevo
        </p>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft aria-hidden />
          Buscar cliente existente
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-client-name">Nombre *</Label>
          <Input
            id="new-client-name"
            ref={nameRef}
            value={draft.name}
            placeholder="Ej. Juan López"
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault()
                phoneRef.current?.focus()
              }
            }}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-client-phone">Teléfono (10 dígitos) *</Label>
          <Input
            id="new-client-phone"
            ref={phoneRef}
            inputMode="numeric"
            className="font-mono text-lg"
            value={digits.length === 10 ? formatPhone(digits) : digits}
            placeholder="867 123 4567"
            onChange={(e) =>
              onChange({ ...draft, phone: onlyDigits(e.target.value).slice(0, 10), takenBy: null })
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault()
                if (draft.name.trim() && digits.length === 10 && !existing) onDone?.()
              }
            }}
          />
          <p
            className={cn(
              'text-sm font-medium',
              missingDigits === 0 ? 'text-success' : 'text-muted-foreground'
            )}
          >
            {phoneHint(digits.length)}
          </p>
        </div>
      </div>

      <label className="flex w-fit cursor-pointer items-center gap-2.5 text-base text-foreground">
        <Checkbox
          checked={draft.isUS}
          onCheckedChange={(v) => onChange({ ...draft, isUS: v === true })}
        />
        Es un número de Estados Unidos (+1)
      </label>

      {existing && (
        <InfoBar
          tone="warning"
          action={
            <Button
              onClick={() => {
                onChange(existingChoice(existing))
                onDone?.()
              }}
            >
              Usar a {existing.name.split(' ')[0]}
            </Button>
          }
        >
          Este teléfono ya está registrado a nombre de <strong>{existing.name}</strong>.
        </InfoBar>
      )}
    </div>
  )
}
