import { useEffect, useId, useRef, useState, type ReactElement, type Ref } from 'react'
import { ArrowLeft, Search, TriangleAlert, UserPlus, UserRound, CircleCheck } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { formatDate, formatPhone, onlyDigits } from '@/lib/format'
import type { ClientSearchResult } from '@/types'
import { deviceLabel, joinEs } from '@/lib/notes'

export type ClientChoice =
  | { kind: 'existing'; client: ClientSearchResult }
  | {
      kind: 'new'
      name: string
      phone: string
      isUS: boolean
      /** Nombre del cliente que ya tiene este teléfono (si lo hay) */
      takenBy?: string | null
    }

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
    return <SelectedClientCard client={value.client} onChangeClient={() => onChange(null)} />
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
  const [searched, setSearched] = useState<{ q: string; data: ClientSearchResult[] } | null>(null)
  const [error, setError] = useState('')
  const [highlight, setHighlight] = useState(0)

  const trimmed = query.trim()
  const active = trimmed.length >= 2
  // Mientras llega la búsqueda nueva se siguen mostrando los resultados anteriores
  const results = active ? (searched?.data ?? []) : []
  const loading = active && searched?.q !== trimmed

  useEffect(() => {
    if (trimmed.length < 2) return
    const timer = setTimeout(() => {
      api<ClientSearchResult[]>(`/clients?withLastNote=true&q=${encodeURIComponent(trimmed)}`)
        .then((data) => {
          setSearched({ q: trimmed, data })
          setError('')
        })
        .catch((err) => {
          setSearched({ q: trimmed, data: [] })
          setError(err instanceof Error ? err.message : 'Error al buscar')
        })
    }, 250)
    return () => clearTimeout(timer)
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
      onChange({ kind: 'existing', client: results[index] })
      onDone?.()
    } else if (trimmed) {
      startNew()
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => Math.min(h + 1, optionCount - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, 0))
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (optionCount > 0 && !loading) pick(highlight)
    }
  }

  const showList = active

  return (
    <div className="flex flex-col gap-2">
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
          id={listId}
          role="listbox"
          className="overflow-hidden rounded-xl border border-border bg-card"
        >
          {loading && results.length === 0 && (
            <p className="px-4 py-3 text-base text-muted-foreground">Buscando…</p>
          )}
          {results.map((c, i) => {
            const last = lastDeviceText(c)
            return (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={i === highlight}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(i)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-3 border-b border-border px-4 py-3 text-left',
                  i === highlight ? 'bg-primary-soft' : 'hover:bg-accent'
                )}
              >
                <UserRound className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold text-foreground">{c.name}</span>
                  {last && (
                    <span className="block truncate text-sm text-muted-foreground">
                      Último equipo: {last}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-base text-foreground">
                  {formatPhone(c.phone)}
                </span>
              </button>
            )
          })}
          {!loading && results.length === 0 && (
            <p className="border-b border-border px-4 py-3 text-base text-muted-foreground">
              No hay ningún cliente con “{trimmed}”.
            </p>
          )}
          <button
            type="button"
            role="option"
            aria-selected={highlight === results.length}
            onMouseEnter={() => setHighlight(results.length)}
            onClick={startNew}
            className={cn(
              'flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-lg font-semibold text-primary',
              highlight === results.length ? 'bg-primary-soft' : 'hover:bg-accent'
            )}
          >
            <UserPlus className="size-5 shrink-0" aria-hidden />
            Registrar cliente nuevo
          </button>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function SelectedClientCard({
  client,
  onChangeClient
}: Readonly<{ client: ClientSearchResult; onChangeClient: () => void }>): ReactElement {
  const last = lastDeviceText(client)
  return (
    <div className="flex items-center gap-4 rounded-xl border-2 border-success/40 bg-emerald-50/60 px-5 py-4">
      <CircleCheck className="size-7 shrink-0 text-success" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-xl font-bold text-foreground">{client.name}</p>
        <p className="font-mono text-lg text-foreground">{formatPhone(client.phone)}</p>
        {last && <p className="mt-0.5 text-base text-muted-foreground">Último equipo: {last}</p>}
      </div>
      <Button variant="outline" onClick={onChangeClient}>
        Cambiar cliente
      </Button>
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
        const owner = list.find((c) => onlyDigits(c.phone ?? '') === digits) ?? null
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
        <div className="flex items-center gap-3 rounded-lg border-2 border-amber-300 bg-amber-50 px-4 py-3">
          <TriangleAlert className="size-6 shrink-0 text-warning" aria-hidden />
          <p className="flex-1 text-base text-foreground">
            Este teléfono ya está registrado a nombre de <strong>{existing.name}</strong>.
          </p>
          <Button
            onClick={() => {
              onChange({ kind: 'existing', client: existing })
              onDone?.()
            }}
          >
            Usar a {existing.name.split(' ')[0]}
          </Button>
        </div>
      )}
    </div>
  )
}
