import { useState, type ReactElement } from 'react'
import { Plus, Star, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { api, isCancelledPin } from '@/lib/api'
import { formatPhone, onlyDigits } from '@/lib/format'
import { toast } from '@/hooks/use-toast'
import type { Client, ClientPhone } from '@/types'

/** "Otros números" del cliente: agregar, quitar o hacer principal. */
export function OtherPhones({
  client,
  disabled,
  onChange
}: Readonly<{
  client: Client
  /** Mientras hay cambios sin guardar arriba (el principal podría cambiar) */
  disabled?: boolean
  onChange: (updated: Client) => void
}>): ReactElement {
  const phones = client.phones ?? []
  const [adding, setAdding] = useState(false)
  const [phone, setPhone] = useState('')
  const [isUS, setIsUS] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const digits = onlyDigits(phone).slice(0, 10)

  async function run(path: string, method: 'POST' | 'DELETE', body?: unknown): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      onChange(await api<Client>(path, { method, body: body ? JSON.stringify(body) : undefined }))
      return true
    } catch (err) {
      if (!isCancelledPin(err))
        setError(err instanceof Error ? err.message : 'No se pudo guardar el número')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(): Promise<void> {
    if (digits.length !== 10) return
    const ok = await run(`/clients/${client.id}/phones`, 'POST', {
      phone: digits,
      phoneCountry: isUS ? 'us' : 'mx'
    })
    if (ok) {
      toast({ title: `Se agregó el ${formatPhone(digits)}` })
      setPhone('')
      setIsUS(false)
      setAdding(false)
    }
  }

  async function makeMain(p: ClientPhone): Promise<void> {
    if (await run(`/clients/${client.id}/phones/${p.id}/main`, 'POST'))
      toast({ title: `Ahora el principal es el ${formatPhone(p.phone)}` })
  }

  async function remove(p: ClientPhone): Promise<void> {
    if (await run(`/clients/${client.id}/phones/${p.id}`, 'DELETE'))
      toast({ title: `Se quitó el ${formatPhone(p.phone)}` })
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-semibold">Otros números</p>
      {phones.length === 0 && !adding && (
        <p className="text-base text-muted-foreground">No tiene otros números.</p>
      )}
      {phones.map((p) => (
        <div
          key={p.id}
          className="flex items-center gap-3 rounded-lg border border-border px-3 py-1.5"
        >
          <span className="flex-1 font-mono text-lg">
            {formatPhone(p.phone)}
            {p.phoneCountry === 'us' && (
              <span className="ml-2 font-sans text-sm text-muted-foreground">(EE. UU.)</span>
            )}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || disabled}
            onClick={() => void makeMain(p)}
          >
            <Star aria-hidden /> Hacer principal
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || disabled}
            onClick={() => void remove(p)}
          >
            <X aria-hidden /> Quitar
          </Button>
        </div>
      ))}
      {adding ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
          <Input
            autoFocus
            aria-label="Otro número (10 dígitos)"
            inputMode="numeric"
            className="w-52 font-mono text-lg"
            placeholder="867 123 4567"
            value={digits.length === 10 ? formatPhone(digits) : digits}
            onChange={(e) => setPhone(onlyDigits(e.target.value).slice(0, 10))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add()
              if (e.key === 'Escape') setAdding(false)
            }}
          />
          <label className="flex cursor-pointer items-center gap-2 text-base">
            <Checkbox checked={isUS} onCheckedChange={(v) => setIsUS(v === true)} />
            Estados Unidos (+1)
          </label>
          <Button disabled={busy || digits.length !== 10} onClick={() => void add()}>
            Agregar
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setAdding(false)}>
            Cancelar
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          className="w-fit"
          disabled={disabled}
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden /> Agregar otro número
        </Button>
      )}
      {disabled && (
        <p className="text-sm text-muted-foreground">
          Guarda o deshaz los cambios de arriba para cambiar los otros números.
        </p>
      )}
      {error && (
        <p role="alert" className="text-base font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
