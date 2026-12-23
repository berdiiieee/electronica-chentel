import { useEffect, useState, type ReactElement } from 'react'
import {
  BellRing,
  Check,
  DatabaseBackup,
  FileInput,
  History,
  KeyRound,
  Lock,
  MessageCircle,
  Monitor,
  MonitorSmartphone,
  Pencil,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  UserRound,
  Users,
  type LucideIcon
} from 'lucide-react'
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
import { BusinessCard } from '@/components/settings/BusinessCard'
import { MessagesCard } from '@/components/settings/MessagesCard'
import { RemindersCard } from '@/components/settings/RemindersCard'
import { TrashCard } from '@/components/settings/TrashCard'
import { DevicesCard } from '@/components/settings/DevicesCard'
import { SecurityCard } from '@/components/settings/SecurityCard'
import { HistoryCard } from '@/components/settings/HistoryCard'
import { BackupsCard } from '@/components/settings/BackupsCard'
import { LabelPrinterCard } from '@/components/settings/LabelPrinterCard'
import { UpdateCard } from '@/components/settings/UpdateCard'
import { LegacyImportCard } from '@/components/settings/LegacyImportCard'
import { formatClock, useAdmin, useAdminKeepAlive } from '@/components/admin/admin-context'
import { useLocation } from 'react-router-dom'
import { pageClass } from '@/components/layout/page-layout'

type SectionId =
  | 'pc'
  | 'trash'
  | 'program'
  | 'business'
  | 'messages'
  | 'reminders'
  | 'technicians'
  | 'backups'
  | 'devices'
  | 'security'
  | 'history'
  | 'import'

interface Section {
  id: SectionId
  label: string
  icon: LucideIcon
  render: () => ReactElement
}

/** Lo que cualquiera puede ver y cambiar (solo afecta a esta PC, o se puede deshacer) */
const PUBLIC: Section[] = [
  {
    id: 'pc',
    label: 'Esta PC: letra y etiqueta',
    icon: Monitor,
    render: () => (
      <>
        <FontSizeCard />
        <LabelPrinterCard />
      </>
    )
  },
  { id: 'trash', label: 'Papelera', icon: Trash2, render: () => <TrashCard /> },
  { id: 'program', label: 'Versión del programa', icon: RefreshCw, render: () => <UpdateCard /> }
]

/** Solo con el PIN del encargado: aplica en todas las PCs o es del sistema */
const ADMIN: Section[] = [
  { id: 'business', label: 'Taller', icon: Store, render: () => <BusinessCard /> },
  {
    id: 'messages',
    label: 'Mensajes de WhatsApp',
    icon: MessageCircle,
    render: () => <MessagesCard />
  },
  { id: 'reminders', label: 'Recordatorios', icon: BellRing, render: () => <RemindersCard /> },
  { id: 'technicians', label: 'Técnicos', icon: Users, render: () => <TechniciansCard /> },
  { id: 'backups', label: 'Respaldos', icon: DatabaseBackup, render: () => <BackupsCard /> },
  { id: 'devices', label: 'PCs enlazadas', icon: MonitorSmartphone, render: () => <DevicesCard /> },
  { id: 'security', label: 'PIN del encargado', icon: KeyRound, render: () => <SecurityCard /> },
  { id: 'history', label: 'Historial', icon: History, render: () => <HistoryCard /> },
  {
    id: 'import',
    label: 'Traer datos del programa anterior',
    icon: FileInput,
    render: () => <LegacyImportCard />
  }
]

const SECTION_KEY = 'chentel-settings-section'
/** De otras pantallas se llega a una sección (el aviso de respaldos manda "respaldos") */
const FOCUS: Record<string, SectionId> = { respaldos: 'backups', tecnicos: 'technicians' }

function savedSection(): SectionId {
  const v = sessionStorage.getItem(SECTION_KEY)
  return [...PUBLIC, ...ADMIN].some((sec) => sec.id === v) ? (v as SectionId) : 'pc'
}

/**
 * Configuración por secciones, una a la vez. Lo que aplica en todas las PCs o es del
 * sistema solo aparece con el PIN del encargado; lo demás lo ve cualquiera.
 */
export default function Settings(): ReactElement {
  const location = useLocation()
  const focus = (location.state as { focus?: string } | null)?.focus
  const { remainingMs, requestAdmin, lock, refresh } = useAdmin()
  const admin = remainingMs > 0
  const [chosen, setChosen] = useState<SectionId>(() => (focus && FOCUS[focus]) || savedSection())
  // Una sección del encargado sin permiso se queda pidiendo el PIN (no se ve su contenido)
  const section = [...PUBLIC, ...ADMIN].find((sec) => sec.id === chosen) ?? PUBLIC[0]
  const isAdminSection = ADMIN.includes(section)
  useAdminKeepAlive(admin && isAdminSection)

  // Al entrar se revisa el permiso (se pudo abrir desde otra pantalla o ya se acabó)
  useEffect(refresh, [refresh])

  // El aviso de respaldos lleva directo a su sección, aunque ya se esté en Configuración
  useEffect(() => {
    const target = focus ? FOCUS[focus] : undefined
    if (!target) return
    const t = setTimeout(() => setChosen(target), 0)
    return () => clearTimeout(t)
  }, [focus, location.key])

  function choose(id: SectionId): void {
    setChosen(id)
    sessionStorage.setItem(SECTION_KEY, id)
  }

  async function unlock(goTo?: SectionId): Promise<void> {
    if (await requestAdmin()) choose(goTo ?? (isAdminSection ? section.id : ADMIN[0].id))
  }

  return (
    <div className={pageClass('detail')}>
      <div className="grid grid-cols-[16rem_1fr] items-start gap-6">
        <nav
          aria-label="Secciones de configuración"
          className="sticky top-6 flex flex-col gap-1 rounded-2xl border border-border bg-card p-2"
        >
          {PUBLIC.map((sec) => (
            <SectionLink
              key={sec.id}
              section={sec}
              active={sec.id === section.id}
              onClick={choose}
            />
          ))}
          <div className="mt-2 border-t border-border px-2 pt-3 pb-1">
            <p className="flex items-center gap-1.5 text-sm font-bold tracking-wide text-muted-foreground uppercase">
              <KeyRound className="size-4" aria-hidden /> Encargado
            </p>
            {admin && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                Abierto · se cierra en{' '}
                <span className="tabular-nums">{formatClock(remainingMs)}</span> sin usarlo
              </p>
            )}
          </div>
          {admin ? (
            <>
              {ADMIN.map((sec) => (
                <SectionLink
                  key={sec.id}
                  section={sec}
                  active={sec.id === section.id}
                  onClick={choose}
                />
              ))}
              <Button variant="outline" className="mt-2" onClick={() => void lock()}>
                <Lock aria-hidden /> Bloquear
              </Button>
            </>
          ) : (
            <Button variant="outline" className="mx-1 mt-1 mb-1" onClick={() => void unlock()}>
              <KeyRound aria-hidden /> Abrir con PIN
            </Button>
          )}
        </nav>

        <div className="flex min-w-0 flex-col gap-5">
          {isAdminSection && !admin ? (
            <LockedSection label={section.label} onUnlock={() => void unlock(section.id)} />
          ) : (
            section.render()
          )}
        </div>
      </div>
    </div>
  )
}

function SectionLink({
  section,
  active,
  onClick
}: Readonly<{
  section: Section
  active: boolean
  onClick: (id: SectionId) => void
}>): ReactElement {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={() => onClick(section.id)}
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-base font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
        active ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-accent'
      )}
    >
      <section.icon className="size-5 shrink-0" aria-hidden />
      {section.label}
    </button>
  )
}

function LockedSection({
  label,
  onUnlock
}: Readonly<{ label: string; onUnlock: () => void }>): ReactElement {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
      <Lock className="size-10 text-muted-foreground" aria-hidden />
      <div>
        <p className="text-xl font-bold text-foreground">{label}</p>
        <p className="mt-1 text-base text-muted-foreground">
          Es una opción del encargado: aplica en todas las PCs. Se abre con el PIN.
        </p>
      </div>
      <Button size="lg" onClick={onUnlock}>
        <KeyRound aria-hidden /> Abrir con PIN
      </Button>
    </section>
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
                  <Button type="submit">
                    <Check aria-hidden />
                    Guardar
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setEditingId(null)}>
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
                    onClick={() => {
                      setEditingId(t.id)
                      setEditName(t.name)
                    }}
                  >
                    <Pencil aria-hidden />
                    Cambiar nombre
                  </Button>
                  {t.active ? (
                    <Button variant="outline" onClick={() => setToDeactivate(t)}>
                      Desactivar
                    </Button>
                  ) : (
                    <Button variant="outline" onClick={() => void update(t, { active: true })}>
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
