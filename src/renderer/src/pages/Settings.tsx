import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import {
  ALargeSmall,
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
  Search,
  Store,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { FONT_SIZE_OPTIONS, getFontSize, setFontSize, type FontSize } from '@/lib/preferences'
import { toast } from '@/hooks/use-toast'
import type { Technician } from '@/types'
import { SettingsGroup, SettingsLoading, SettingsRow } from '@/components/settings/rows'
import { UnsavedContext } from '@/components/settings/unsaved'
import { useBreadcrumb } from '@/lib/breadcrumb'
import { normalizeText } from '@/lib/format'
import { useConfirm } from '@/hooks/use-confirm'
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
import { useBlocker, useLocation } from 'react-router-dom'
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

/** Lo que encuentra el buscador: cada opción, en qué sección está y su renglón (id) */
const OPTIONS: { label: string; words?: string; section: SectionId; anchor?: string }[] = [
  { label: 'Tamaño de letra', words: 'grande zoom pantalla', section: 'pc', anchor: 'opt-letra' },
  { label: 'Impresora de etiquetas', words: 'dymo', section: 'pc', anchor: 'opt-impresora' },
  {
    label: 'Forma de imprimir',
    words: 'etiqueta dymo blanco girada',
    section: 'pc',
    anchor: 'opt-forma'
  },
  {
    label: 'Acomodar la etiqueta',
    words: 'margen diseño dymo',
    section: 'pc',
    anchor: 'opt-acomodo'
  },
  { label: 'Imprimir etiqueta de prueba', words: 'dymo', section: 'pc', anchor: 'opt-prueba' },
  { label: 'Papelera', words: 'recuperar borrado vaciar', section: 'trash' },
  {
    label: 'Buscar versión nueva',
    words: 'actualizar actualizacion',
    section: 'program',
    anchor: 'opt-version'
  },
  { label: 'Nombre del taller', words: 'negocio', section: 'business', anchor: 'opt-nombre' },
  { label: 'Horario', words: 'horas', section: 'business', anchor: 'opt-horario' },
  { label: 'Días de garantía', section: 'business', anchor: 'opt-garantia' },
  {
    label: 'Mensaje al recibir el equipo',
    words: 'whatsapp',
    section: 'messages',
    anchor: 'opt-templateReceived'
  },
  {
    label: 'Mensaje cuando ya está listo',
    words: 'whatsapp',
    section: 'messages',
    anchor: 'opt-templateReady'
  },
  {
    label: 'Mensaje de recordatorio',
    words: 'whatsapp',
    section: 'messages',
    anchor: 'opt-templateReminder'
  },
  {
    label: 'Mensaje al entregar',
    words: 'whatsapp',
    section: 'messages',
    anchor: 'opt-templateDelivered'
  },
  {
    label: 'Días para recordar',
    words: 'recordatorio aviso',
    section: 'reminders',
    anchor: 'opt-recordar'
  },
  {
    label: 'Agregar técnico',
    words: 'tecnicos personas',
    section: 'technicians',
    anchor: 'opt-tecnico'
  },
  { label: 'Respaldar ahora', words: 'copia', section: 'backups', anchor: 'opt-respaldar' },
  {
    label: 'Restaurar un respaldo',
    words: 'recuperar',
    section: 'backups',
    anchor: 'opt-restaurar'
  },
  { label: 'Carpeta de respaldos', section: 'backups', anchor: 'opt-carpeta' },
  {
    label: 'Contraseña de respaldos',
    words: 'clave',
    section: 'backups',
    anchor: 'opt-contrasena'
  },
  {
    label: 'Etiqueta de recuperación',
    words: 'codigo',
    section: 'backups',
    anchor: 'opt-etiqueta-recuperacion'
  },
  {
    label: 'Enlazar otra PC',
    words: 'computadora red codigo',
    section: 'devices',
    anchor: 'opt-enlazar'
  },
  {
    label: 'Cambiar PIN',
    words: 'clave encargado seguridad',
    section: 'security',
    anchor: 'opt-pin'
  },
  { label: 'Historial', words: 'quien hizo acciones', section: 'history' },
  {
    label: 'Traer datos del programa anterior',
    words: 'access importar',
    section: 'import',
    anchor: 'opt-importar'
  }
]

function searchOptions(query: string): typeof OPTIONS {
  const words = normalizeText(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return OPTIONS.filter((o) => {
    const text = normalizeText(`${o.label} ${o.words ?? ''}`)
    return words.every((w) => text.includes(w))
  }).slice(0, 7)
}

/** Lleva a un renglón: lo abre si está cerrado, lo centra y lo marca un momento. */
function revealOption(anchor: string): boolean {
  const el = document.getElementById(anchor)
  if (!el) return false
  el.querySelector<HTMLButtonElement>(':scope > button[aria-expanded="false"]')?.click()
  el.scrollIntoView({ block: 'center' })
  el.classList.add('option-found')
  setTimeout(() => el.classList.remove('option-found'), 2000)
  return true
}

const SECTION_KEY = 'chentel-settings-section'
/** De otras pantallas se llega a una sección (el aviso de respaldos manda "respaldos", el de la versión "version") */
const FOCUS: Record<string, SectionId> = {
  respaldos: 'backups',
  tecnicos: 'technicians',
  version: 'program',
  pc: 'pc'
}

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

  useBreadcrumb([{ label: 'Configuración' }, { label: section.label, id: section.id }])

  /* ---------------- cambios sin guardar ---------------- */
  const [unsaved, setUnsaved] = useState(false)
  const [confirmDialog, confirm] = useConfirm()
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      unsaved && currentLocation.pathname !== nextLocation.pathname
  )

  const choose = useCallback(
    async (id: SectionId): Promise<boolean> => {
      if (id === chosen) return true
      if (unsaved && !(await confirm(LEAVE_TEXTS))) return false
      setChosen(id)
      sessionStorage.setItem(SECTION_KEY, id)
      return true
    },
    [chosen, unsaved, confirm]
  )

  // El aviso de respaldos y el de la versión llevan directo a su sección, aunque ya se esté
  // en Configuración (si hay cambios sin guardar, también pregunta)
  const chooseNow = useRef(choose)
  useEffect(() => {
    chooseNow.current = choose
  })
  useEffect(() => {
    const target = focus ? FOCUS[focus] : undefined
    if (!target) return
    const t = setTimeout(() => void chooseNow.current(target), 0)
    return () => clearTimeout(t)
  }, [focus, location.key])

  async function unlock(goTo?: SectionId): Promise<void> {
    if (await requestAdmin()) void choose(goTo ?? (isAdminSection ? section.id : ADMIN[0].id))
  }

  /* ---------------- buscador ---------------- */
  const [anchor, setAnchor] = useState<string | null>(null)
  const visible = !isAdminSection || admin
  // La sección puede tardar en cargar: se intenta hasta que aparece el renglón. Si pide
  // PIN, se espera a que lo pongan.
  useEffect(() => {
    if (!anchor || !visible) return
    let tries = 0
    const timer = setInterval(() => {
      tries += 1
      if (revealOption(anchor) || tries > 30) {
        clearInterval(timer)
        setAnchor(null)
      }
    }, 100)
    return () => clearInterval(timer)
  }, [anchor, visible, chosen])

  async function openOption(o: (typeof OPTIONS)[number]): Promise<void> {
    if (await choose(o.section)) setAnchor(o.anchor ?? null)
  }

  const link = (sec: Section): ReactElement => (
    <SectionLink
      key={sec.id}
      section={sec}
      active={sec.id === section.id}
      onClick={(id) => void choose(id)}
    />
  )

  return (
    <UnsavedContext.Provider value={setUnsaved}>
      {confirmDialog}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        {...LEAVE_TEXTS}
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
      <div className={pageClass('detail', '@container/settings')}>
        {/* Sin espacio, el menú de secciones se reduce a íconos y el buscador queda arriba */}
        <div className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-5 gap-y-3 @min-[54rem]/settings:grid-cols-[16.5rem_minmax(0,1fr)] @min-[54rem]/settings:grid-rows-[auto_1fr] @min-[54rem]/settings:gap-x-8">
          <OptionSearch onPick={(o) => void openOption(o)} />
          <nav aria-label="Secciones de configuración" className="flex flex-col gap-1">
            {PUBLIC.map(link)}
            <div className="mt-2 border-t border-black/10 pt-3">
              <p
                title="Opciones del encargado"
                className="flex items-center justify-center gap-1.5 text-sm font-semibold text-muted-foreground @min-[54rem]/settings:justify-start @min-[54rem]/settings:px-3"
              >
                <KeyRound className="size-4" aria-hidden />
                <span className={WIDE_TEXT}>Encargado</span>
              </p>
              {admin && (
                <p className={cn(WIDE_TEXT, 'mt-0.5 px-3 text-sm text-muted-foreground')}>
                  Abierto · se cierra en{' '}
                  <span className="tabular-nums">{formatClock(remainingMs)}</span> sin usarlo
                </p>
              )}
            </div>
            {admin ? (
              <>
                {ADMIN.map(link)}
                <NavAction icon={Lock} label="Bloquear" onClick={() => void lock()} />
              </>
            ) : (
              <NavAction icon={KeyRound} label="Abrir con PIN" onClick={() => void unlock()} />
            )}
          </nav>

          <div className="flex min-w-0 flex-col gap-6 @min-[54rem]/settings:col-start-2 @min-[54rem]/settings:row-span-2 @min-[54rem]/settings:row-start-1">
            {visible ? (
              section.render()
            ) : (
              <LockedSection label={section.label} onUnlock={() => void unlock(section.id)} />
            )}
          </div>
        </div>
      </div>
    </UnsavedContext.Provider>
  )
}

const LEAVE_TEXTS = {
  title: '¿Salir sin guardar?',
  description: 'Los cambios de esta sección se van a perder.',
  confirmLabel: 'Sí, salir sin guardar',
  cancelLabel: 'Seguir aquí',
  destructive: true
}

/** Texto del menú de secciones: con espacio se ve; reducido a íconos, se esconde */
const WIDE_TEXT = 'hidden @min-[54rem]/settings:inline'

/** "Buscar una opción": como en Windows 11, los resultados salen debajo al escribir. */
function OptionSearch({
  onPick
}: Readonly<{ onPick: (o: (typeof OPTIONS)[number]) => void }>): ReactElement {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const results = searchOptions(query)
  const open = query.trim().length > 0

  function pick(o: (typeof OPTIONS)[number]): void {
    setQuery('')
    input.current?.blur()
    onPick(o)
  }

  return (
    <div className="relative col-span-2 @min-[54rem]/settings:col-span-1">
      <Input
        ref={input}
        role="combobox"
        aria-label="Buscar una opción"
        aria-expanded={open}
        aria-controls="settings-results"
        placeholder="Buscar una opción"
        className="pr-10"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onBlur={() => setTimeout(() => setQuery(''), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setQuery('')
          else if (e.key === 'Enter' && results[active]) pick(results[active])
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const step = e.key === 'ArrowDown' ? 1 : -1
            setActive((i) => Math.min(Math.max(0, i + step), Math.max(0, results.length - 1)))
          }
        }}
      />
      <Search
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      {open && (
        <ul
          id="settings-results"
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-black/10 bg-popover p-1 shadow-lg"
        >
          {results.length === 0 && (
            <li className="px-3 py-2.5 text-base text-muted-foreground">
              No hay opciones con “{query.trim()}”
            </li>
          )}
          {results.map((o, i) => {
            const sec = [...PUBLIC, ...ADMIN].find((x) => x.id === o.section)
            return (
              <li
                key={o.label}
                role="option"
                aria-selected={i === active}
                // Antes de que el campo pierda el cursor (si no, la lista se cierra primero)
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(o)
                }}
                className={cn(
                  'cursor-pointer rounded-lg px-3 py-2 hover:bg-accent',
                  i === active && 'bg-primary-soft'
                )}
              >
                <span className="block text-base">{o.label}</span>
                <span className="block text-sm text-muted-foreground">{sec?.label}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const NAV_ITEM =
  'relative flex min-h-11 cursor-pointer items-center justify-center gap-3 rounded-lg py-2 text-left text-base transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 @min-[54rem]/settings:justify-start @min-[54rem]/settings:px-3'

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
      title={section.label}
      aria-label={section.label}
      aria-current={active ? 'page' : undefined}
      onClick={() => onClick(section.id)}
      className={cn(
        NAV_ITEM,
        active
          ? 'bg-primary-soft font-semibold before:absolute before:top-1/2 before:left-0 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-primary'
          : 'font-medium'
      )}
    >
      <section.icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
      <span className={WIDE_TEXT}>{section.label}</span>
    </button>
  )
}

/** "Abrir con PIN" y "Bloquear", al final del menú de secciones */
function NavAction({
  icon: Icon,
  label,
  onClick
}: Readonly<{ icon: LucideIcon; label: string; onClick: () => void }>): ReactElement {
  return (
    <Button
      variant="outline"
      title={label}
      aria-label={label}
      className="mt-2 px-0 has-[>svg]:px-0"
      onClick={onClick}
    >
      <Icon aria-hidden />
      <span className={WIDE_TEXT}>{label}</span>
    </Button>
  )
}

function LockedSection({
  label,
  onUnlock
}: Readonly<{ label: string; onUnlock: () => void }>): ReactElement {
  return (
    <section className="flex flex-col items-center gap-4 rounded-lg border border-border bg-card px-6 py-14 text-center">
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
  /** null mientras cargan */
  const [technicians, setTechnicians] = useState<Technician[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [toDeactivate, setToDeactivate] = useState<Technician | null>(null)

  const load = useCallback((): void => {
    api<Technician[]>('/technicians?all=true')
      .then(setTechnicians)
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la lista de técnicos')
      )
  }, [])
  useEffect(load, [load])

  function replace(t: Technician): void {
    setTechnicians((list) => {
      const prev = list ?? []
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
    <SettingsGroup description="Las personas que reciben y reparan equipos. Aparecen como botones al hacer una nota.">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <SettingsRow
          id="opt-tecnico"
          icon={UserPlus}
          title="Agregar técnico"
          description="Como lo conocen en el taller"
          htmlFor="new-tech"
        >
          <Input
            id="new-tech"
            className="w-64"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nombre"
          />
          <Button type="submit" disabled={!newName.trim() || saving}>
            <Plus aria-hidden />
            {saving ? 'Agregando…' : 'Agregar'}
          </Button>
        </SettingsRow>
      </form>

      {technicians === null && (
        <SettingsLoading
          error={loadError}
          onRetry={() => {
            setLoadError('')
            load()
          }}
        />
      )}
      {technicians?.length === 0 && (
        <SettingsRow
          icon={Users}
          title="Todavía no hay técnicos"
          description="Agrega al menos uno para registrar quién recibe cada equipo."
        />
      )}
      {technicians?.map((t) =>
        editingId === t.id ? (
          <form
            key={t.id}
            onSubmit={(e) => {
              e.preventDefault()
              if (editName.trim() && editName.trim() !== t.name) {
                void update(t, { name: editName.trim() })
              }
              setEditingId(null)
            }}
          >
            <SettingsRow icon={UserRound} title={`Nombre nuevo de ${t.name}`}>
              <Input
                autoFocus
                className="w-64"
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
            </SettingsRow>
          </form>
        ) : (
          <SettingsRow
            key={t.id}
            icon={UserRound}
            title={t.name}
            muted={!t.active}
            description={t.active ? undefined : 'Inactivo: no aparece al hacer notas'}
          >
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
          </SettingsRow>
        )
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
    </SettingsGroup>
  )
}

/* ------------------------------------------------------------------ */

function FontSizeCard(): ReactElement {
  const [size, setSize] = useState<FontSize>(getFontSize())

  return (
    <SettingsGroup title="Pantalla">
      <SettingsRow
        id="opt-letra"
        icon={ALargeSmall}
        title="Tamaño de letra"
        description="Cambia todo el programa en esta PC. Las otras no cambian."
      >
        <div role="radiogroup" aria-label="Tamaño de letra" className="flex flex-wrap gap-1.5">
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
                  'flex h-16 min-w-[5.5rem] cursor-pointer flex-col items-center justify-end gap-1 rounded-lg border px-3 pb-1.5 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-black/[0.09] border-b-black/[0.2] bg-card hover:bg-[#f9f9f9]'
                )}
              >
                {/* Muestra en tamaño fijo (px) para comparar las opciones */}
                <span
                  style={{ fontSize: `${opt.px * 1.25}px` }}
                  className="leading-none font-semibold"
                >
                  Aa
                </span>
                <span className="text-sm font-medium">{opt.label}</span>
              </button>
            )
          })}
        </div>
      </SettingsRow>
    </SettingsGroup>
  )
}
