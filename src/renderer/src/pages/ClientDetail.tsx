import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { NotesTable } from '@/components/notes/NotesTable'
import { OtherPhones } from '@/components/clients/OtherPhones'
import { TEXTAREA_CLASS } from '@/components/notes/styles'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { useLiveRefresh } from '@/lib/system'
import { formatPhone, onlyDigits } from '@/lib/format'
import type { Client } from '@/types'
import { pageClass } from '@/components/layout/page-layout'
import { TableScroll } from '@/components/common/TableScroll'
import { useNotePages } from '@/lib/use-note-pages'

interface Form {
  name: string
  phone: string
  isUS: boolean
  email: string
  address: string
  notes: string
}

function toForm(c: Client): Form {
  return {
    name: c.name,
    // Con espacios, como en el resto del programa (al guardar se quitan)
    phone: c.phone ? formatPhone(c.phone) : '',
    isUS: c.phoneCountry === 'us',
    email: c.email ?? '',
    address: c.address ?? '',
    notes: c.notes ?? ''
  }
}

/** Ficha del cliente: sus datos (editables), sus notas y "Nueva nota para este cliente". */
export default function ClientDetail(): ReactElement {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [confirmDialog, confirm] = useConfirm()
  const [client, setClient] = useState<(Client & { noteCount: number }) | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)

  const dirty = !!client && !!form && JSON.stringify(toForm(client)) !== JSON.stringify(form)

  const notePages = useNotePages(id ? `clientId=${encodeURIComponent(id)}` : null)
  const { notes } = notePages

  const load = useCallback(
    (keepForm: boolean): void => {
      if (!id) return
      api<Client & { noteCount: number }>(`/clients/${id}`)
        .then((c) => {
          setClient(c)
          if (!keepForm) setForm(toForm(c))
          setError('')
        })
        .catch((err) =>
          setError(err instanceof Error ? err.message : 'No se pudo cargar el cliente')
        )
    },
    [id]
  )

  useEffect(() => {
    const t = setTimeout(() => load(false), 0)
    return () => clearTimeout(t)
  }, [load])
  // Si llega un cambio de la otra PC mientras se edita, no se borra lo escrito
  useLiveRefresh(['Client', 'ServiceNote', 'NoteItem'], () => {
    load(dirty)
    notePages.refresh()
  })

  async function save(): Promise<void> {
    if (!client || !form) return
    setSaving(true)
    setSaveError('')
    try {
      const updated = await api<Client>(`/clients/${client.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: form.name.trim(),
          phone: onlyDigits(form.phone),
          phoneCountry: form.isUS ? 'us' : 'mx',
          email: form.email,
          address: form.address,
          notes: form.notes
        })
      })
      setClient({ ...client, ...updated })
      setForm(toForm(updated))
      toast({ title: 'Datos guardados' })
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'No se guardaron los cambios')
    } finally {
      setSaving(false)
    }
  }

  async function remove(): Promise<void> {
    if (!client) return
    const ok = await confirm({
      title: `¿Mandar a ${client.name} a la Papelera?`,
      description: 'Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    try {
      await api(`/clients/${client.id}`, { method: 'DELETE' })
      toast({ title: `${client.name} se mandó a la Papelera` })
      navigate('/clients')
    } catch (err) {
      toast({
        title: 'No se pudo borrar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    }
  }

  const back = (
    <Link
      to="/clients"
      className="flex w-fit items-center gap-2 text-lg font-semibold text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-5" aria-hidden /> Clientes
    </Link>
  )

  if (!client || !form) {
    return (
      <div className={pageClass('detail')}>
        {back}
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-lg text-red-800"
          >
            {error}
          </p>
        ) : (
          <p className="text-lg text-muted-foreground">Cargando…</p>
        )}
      </div>
    )
  }

  const phoneOk = onlyDigits(form.phone).length === 10
  const set = (patch: Partial<Form>): void => setForm({ ...form, ...patch })

  return (
    <div className={pageClass('detail')}>
      {confirmDialog}
      {back}

      <section className="flex items-center gap-6 rounded-2xl border border-border bg-card px-6 py-5">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-3xl font-bold text-foreground">{client.name}</h1>
          <p className="text-xl text-foreground">
            {formatPhone(client.phone)}
            {(client.phones ?? []).map((p) => (
              <span key={p.id} className="text-muted-foreground">
                {' · '}
                {formatPhone(p.phone)}
              </span>
            ))}
          </p>
          {client.otherNames && (
            <p className="text-base text-muted-foreground">
              También aparecía como: {client.otherNames.split('\n').join(', ')}
            </p>
          )}
        </div>
        <Button
          size="lg"
          className="h-14 px-6 text-lg"
          onClick={() => navigate('/notes/new', { state: { clientId: client.id } })}
        >
          <Plus className="size-6" aria-hidden /> Nueva nota para este cliente
        </Button>
      </section>

      {/* Primero sus notas: casi siempre se abre la ficha para ver qué ha traído */}
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">
          Sus notas <span className="font-normal text-muted-foreground">({client.noteCount})</span>
        </h2>
        {notePages.loading && notes.length === 0 ? (
          <p className="text-lg text-muted-foreground">Cargando notas…</p>
        ) : notes.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-lg text-muted-foreground">
            Todavía no tiene notas.
          </p>
        ) : (
          <TableScroll
            className="max-h-[32rem]"
            rows={notes.length}
            hasMore={notePages.hasMore}
            loadingMore={notePages.loadingMore}
            onEndReached={notePages.loadMore}
          >
            <NotesTable notes={notes} hideClient label="Notas del cliente" />
          </TableScroll>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-6 py-5">
        <h2 className="text-xl font-bold">Datos del cliente</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="c-name">Nombre *</Label>
            <Input id="c-name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="c-phone">Teléfono principal (10 dígitos) *</Label>
            <Input
              id="c-phone"
              inputMode="numeric"
              value={form.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="c-email">Correo</Label>
            <Input
              id="c-email"
              value={form.email}
              onChange={(e) => set({ email: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="c-address">Dirección</Label>
            <Input
              id="c-address"
              value={form.address}
              onChange={(e) => set({ address: e.target.value })}
            />
          </div>
        </div>
        <label className="flex w-fit cursor-pointer items-center gap-3 text-base">
          <Switch checked={form.isUS} onCheckedChange={(v) => set({ isUS: v })} />
          El principal es un número de Estados Unidos (+1)
        </label>
        <OtherPhones
          client={client}
          disabled={dirty}
          onChange={(updated) => {
            setClient({ ...client, ...updated })
            setForm(toForm({ ...client, ...updated }))
          }}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="c-notes">Notas del cliente</Label>
          <textarea
            id="c-notes"
            className={TEXTAREA_CLASS}
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </div>
        {saveError && (
          <p
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-base text-red-800"
          >
            {saveError}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button
            variant="destructive"
            size="lg"
            onClick={() => void remove()}
            disabled={saving || client.noteCount > 0}
            title={
              client.noteCount > 0 ? 'Tiene notas: primero hay que borrar sus notas' : undefined
            }
          >
            <Trash2 aria-hidden /> Mandar a la Papelera
          </Button>
          {client.noteCount > 0 && (
            <span className="text-base text-muted-foreground">
              No se puede borrar mientras tenga notas.
            </span>
          )}
          <div className="ml-auto flex gap-3">
            {dirty && (
              <Button
                variant="outline"
                size="lg"
                disabled={saving}
                onClick={() => setForm(toForm(client))}
              >
                Deshacer cambios
              </Button>
            )}
            <Button
              size="lg"
              disabled={!dirty || saving || !form.name.trim() || !phoneOk}
              onClick={() => void save()}
            >
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        </div>
        {dirty && !phoneOk && (
          <p className="text-base font-semibold text-warning">El teléfono debe tener 10 dígitos.</p>
        )}
      </section>
    </div>
  )
}
