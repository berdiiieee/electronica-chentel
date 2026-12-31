import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Merge, Plus, Trash2 } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { NotesTable } from '@/components/notes/NotesTable'
import { MergeDialog } from '@/components/clients/MergeDialog'
import { OtherPhones } from '@/components/clients/OtherPhones'
import { TEXTAREA_CLASS } from '@/components/notes/styles'
import { useConfirm } from '@/hooks/use-confirm'
import { useLeaveGuard } from '@/hooks/use-leave-guard'
import { MissingFields } from '@/components/common/MissingFields'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { useBreadcrumb } from '@/lib/breadcrumb'
import { GO_BACK } from '@/lib/list-place'
import { useLiveRefresh } from '@/lib/system'
import { formatPhone, onlyDigits } from '@/lib/format'
import { PHONE_LENGTH } from '@/lib/phone'
import { undoTrash } from '@/lib/undo'
import { usePhoneInput } from '@/lib/use-phone-input'
import type { Client } from '@/types'
import { pageClass } from '@/components/layout/page-layout'
import { PageLoading } from '@/components/layout/PageLoading'
import { TableScroll } from '@/components/common/TableScroll'
import { useNotePages } from '@/lib/use-note-pages'

interface Form {
  name: string
  /** Solo dígitos: usePhoneInput los enseña separados */
  phone: string
  isUS: boolean
  noPhone: boolean
  email: string
  address: string
  notes: string
}

function toForm(c: Client): Form {
  return {
    name: c.name,
    phone: onlyDigits(c.phone ?? ''),
    isUS: c.phoneCountry === 'us',
    noPhone: !c.phone,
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
  useBreadcrumb(client && [{ label: 'Clientes', to: '/clients' }, { label: client.name }])
  const [form, setForm] = useState<Form | null>(null)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [merging, setMerging] = useState(false)

  const phoneInput = usePhoneInput(form?.phone ?? '', (phone, country) =>
    setForm((f) => f && { ...f, phone, noPhone: false, ...(country && { isUS: country === 'us' }) })
  )

  const dirty = !!client && !!form && JSON.stringify(toForm(client)) !== JSON.stringify(form)
  const removed = useRef(false)
  const leaveDialog = useLeaveGuard(() => dirty && !removed.current)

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
          phone: form.noPhone ? null : form.phone,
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
      toast({
        title: `${client.name} se mandó a la Papelera`,
        action: undoTrash('client', client.id, client.name)
      })
      removed.current = true
      navigate('/clients', { state: GO_BACK })
    } catch (err) {
      toast({
        title: 'No se pudo borrar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    }
  }

  if (!client || !form) {
    if (!error) return <PageLoading text="Cargando cliente…" />
    return (
      <div className={pageClass('detail')}>
        <LoadError
          error={error}
          onRetry={() => {
            setError('')
            load(false)
          }}
        />
      </div>
    )
  }

  const missing: string[] = []
  if (!form.name.trim()) missing.push('nombre')
  if (!form.noPhone && form.phone.length !== PHONE_LENGTH) missing.push('teléfono de 10 dígitos')
  const set = (patch: Partial<Form>): void => setForm({ ...form, ...patch })

  return (
    <div className={pageClass('detail')}>
      {confirmDialog}
      {leaveDialog}
      {merging && (
        <MergeDialog
          client={client}
          onClose={() => setMerging(false)}
          onMerged={() => {
            load(false)
            notePages.refresh()
          }}
        />
      )}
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
              También aparece como: {client.otherNames.split('\n').join(', ')}
            </p>
          )}
        </div>
        <Button
          size="lg"
          data-main-key={dirty ? undefined : true}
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
        ) : notePages.error && notes.length === 0 ? (
          <LoadError error={notePages.error} onRetry={notePages.retry} />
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
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold">Datos del cliente</h2>
          <Button
            variant="outline"
            disabled={dirty || saving}
            title={dirty ? 'Primero guarda los cambios' : 'La misma persona está en dos fichas'}
            onClick={() => setMerging(true)}
          >
            <Merge aria-hidden /> ¿Está repetido? Juntar con otra ficha…
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="c-name">Nombre *</Label>
            <Input id="c-name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="c-phone">
              Teléfono principal (10 dígitos){form.noPhone ? '' : ' *'}
            </Label>
            <Input
              id="c-phone"
              inputMode="numeric"
              placeholder={form.noPhone ? 'Sin teléfono' : undefined}
              {...phoneInput}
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
          <Switch
            checked={form.isUS}
            disabled={form.noPhone}
            onCheckedChange={(v) => set({ isUS: v })}
          />
          El principal es un número de Estados Unidos (+1)
        </label>
        {/* Con otros números, primero se elige cuál es el principal */}
        {(client.phones ?? []).length === 0 && (
          <label className="flex w-fit cursor-pointer items-center gap-3 text-base">
            <Switch
              checked={form.noPhone}
              onCheckedChange={(v) => set({ noPhone: v, phone: '', isUS: false })}
            />
            No tiene teléfono (no se le avisa por WhatsApp)
          </label>
        )}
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
        {saveError && <InfoBar tone="error">{saveError}</InfoBar>}
        <div className="flex flex-wrap items-center gap-3">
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
              data-main-key={dirty || undefined}
              disabled={!dirty || saving || missing.length > 0}
              onClick={() => void save()}
            >
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        </div>
        {dirty && <MissingFields missing={missing} />}
      </section>
    </div>
  )
}
