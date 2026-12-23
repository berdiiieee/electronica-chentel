import { useEffect, useState, type ReactElement } from 'react'
import { Check, Pencil, Plus, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { FONT_SIZE_OPTIONS, getFontSize, setFontSize, type FontSize } from '@/lib/preferences'
import { toast } from '@/hooks/use-toast'
import type { Technician } from '@/types'
import { SettingsCard as Card } from '@/components/settings/SettingsCard'
import { MessagesCard } from '@/components/settings/MessagesCard'
import { TrashCard } from '@/components/settings/TrashCard'
import { DevicesCard } from '@/components/settings/DevicesCard'
import { SecurityCard } from '@/components/settings/SecurityCard'
import { HistoryCard } from '@/components/settings/HistoryCard'
import { BackupsCard } from '@/components/settings/BackupsCard'
import { LabelPrinterCard } from '@/components/settings/LabelPrinterCard'
import { UpdateCard } from '@/components/settings/UpdateCard'
import { LegacyImportCard } from '@/components/settings/LegacyImportCard'
import { useLocation } from 'react-router-dom'

export default function Settings(): ReactElement {
  const location = useLocation()
  const focus = (location.state as { focus?: string } | null)?.focus

  // El aviso de respaldos lleva directo a su tarjeta
  useEffect(() => {
    if (focus)
      document.getElementById(focus)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [focus, location.key])

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-8 py-6">
      <TechniciansCard />
      <MessagesCard />
      <FontSizeCard />
      <LabelPrinterCard />
      <DevicesCard />
      <div id="respaldos" className="scroll-mt-6">
        <BackupsCard />
      </div>
      <UpdateCard />
      <LegacyImportCard />
      <SecurityCard />
      <TrashCard />
      <HistoryCard />
    </div>
  )
}

/* ------------------------------------------------------------------ */

function TechniciansCard(): ReactElement {
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [loading, setLoading] = useState(true)
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [toDeactivate, setToDeactivate] = useState<Technician | null>(null)

  useEffect(() => {
    api<Technician[]>('/technicians?all=true')
      .then(setTechnicians)
      .catch((err) =>
        toast({
          title: 'No se pudo cargar la lista de técnicos',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      )
      .finally(() => setLoading(false))
  }, [])

  function replace(t: Technician): void {
    setTechnicians((prev) => {
      const exists = prev.some((p) => p.id === t.id)
      const next = exists ? prev.map((p) => (p.id === t.id ? t : p)) : [...prev, t]
      return next.sort(
        (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es')
      )
    })
  }

  async function add(): Promise<void> {
    const name = newName.trim()
    if (!name) return
    setSaving(true)
    try {
      const t = await api<Technician>('/technicians', {
        method: 'POST',
        body: JSON.stringify({ name })
      })
      replace(t)
      setNewName('')
      toast({ title: `${t.name} quedó registrado` })
    } catch (err) {
      toast({
        title: 'No se pudo agregar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    } finally {
      setSaving(false)
    }
  }

  async function update(t: Technician, data: { name?: string; active?: boolean }): Promise<void> {
    try {
      const updated = await api<Technician>(`/technicians/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      })
      replace(updated)
      if (data.active === false) toast({ title: `${updated.name} ya no aparece al hacer notas` })
      if (data.active === true) toast({ title: `${updated.name} está activo de nuevo` })
      if (data.name) toast({ title: 'Nombre actualizado' })
    } catch (err) {
      toast({
        title: 'No se pudo guardar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    }
  }

  return (
    <Card
      title="Técnicos"
      description="Las personas que reciben y reparan equipos. Aparecen como botones al hacer una nota."
    >
      <form
        className="mb-5 flex items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="new-tech">Agregar técnico</Label>
          <Input
            id="new-tech"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nombre, como lo conocen en el taller"
          />
        </div>
        <Button type="submit" disabled={!newName.trim() || saving}>
          <Plus aria-hidden />
          Agregar
        </Button>
      </form>

      {loading ? (
        <p className="text-base text-muted-foreground">Cargando…</p>
      ) : technicians.length === 0 ? (
        <p className="rounded-xl bg-secondary px-4 py-3 text-base text-muted-foreground">
          Todavía no hay técnicos. Agrega al menos uno para registrar quién recibe cada equipo.
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {technicians.map((t) => (
            <li
              key={t.id}
              className={cn('flex items-center gap-3 px-4 py-3', !t.active && 'bg-secondary')}
            >
              <UserRound className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {editingId === t.id ? (
                <form
                  className="flex flex-1 items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (editName.trim() && editName.trim() !== t.name) {
                      void update(t, { name: editName.trim() })
                    }
                    setEditingId(null)
                  }}
                >
                  <Input
                    autoFocus
                    aria-label={`Nuevo nombre de ${t.name}`}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setEditingId(null)}
                  />
                  <Button type="submit" size="sm">
                    <Check aria-hidden />
                    Guardar
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingId(null)}
                  >
                    Cancelar
                  </Button>
                </form>
              ) : (
                <>
                  <span
                    className={cn(
                      'flex-1 text-lg font-semibold',
                      !t.active && 'text-muted-foreground'
                    )}
                  >
                    {t.name}
                    {!t.active && <span className="ml-2 text-sm font-medium">(inactivo)</span>}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditingId(t.id)
                      setEditName(t.name)
                    }}
                  >
                    <Pencil aria-hidden />
                    Cambiar nombre
                  </Button>
                  {t.active ? (
                    <Button variant="outline" size="sm" onClick={() => setToDeactivate(t)}>
                      Desactivar
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void update(t, { active: true })}
                    >
                      Activar
                    </Button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!toDeactivate}
        title={`¿Desactivar a ${toDeactivate?.name ?? ''}?`}
        description="Ya no aparecerá al hacer notas nuevas. Sus notas anteriores se conservan y puedes activarlo de nuevo cuando quieras."
        confirmLabel="Sí, desactivar"
        onConfirm={() => {
          if (toDeactivate) void update(toDeactivate, { active: false })
          setToDeactivate(null)
        }}
        onCancel={() => setToDeactivate(null)}
      />
    </Card>
  )
}

/* ------------------------------------------------------------------ */

function FontSizeCard(): ReactElement {
  const [size, setSize] = useState<FontSize>(getFontSize())

  return (
    <Card
      title="Tamaño de letra"
      description="Cambia el tamaño de todo el programa en esta computadora. No afecta a las otras PCs."
    >
      <div role="radiogroup" aria-label="Tamaño de letra" className="grid grid-cols-4 gap-3">
        {FONT_SIZE_OPTIONS.map((opt) => {
          const selected = size === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                setSize(opt.value)
                setFontSize(opt.value)
              }}
              className={cn(
                'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 px-4 py-5 transition-colors',
                selected
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-border bg-card text-foreground hover:bg-accent'
              )}
            >
              {/* Vista previa en tamaño fijo (px) para comparar las opciones */}
              <span style={{ fontSize: `${opt.px * 1.5}px` }} className="leading-none font-bold">
                Aa
              </span>
              <span className="text-base font-semibold">
                {selected && '✓ '}
                {opt.label}
              </span>
            </button>
          )
        })}
      </div>
    </Card>
  )
}
