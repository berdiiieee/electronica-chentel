import { useState, type ReactElement } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  BellRing,
  ChartColumn,
  ClipboardList,
  Package,
  PackagePlus,
  Plus,
  Settings,
  Users,
  Wrench
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useReminderCount } from '@/lib/use-reminder-count'
import { RemindersDialog } from '@/components/notes/RemindersDialog'

const navItems = [
  { to: '/notes', label: 'Notas', icon: ClipboardList },
  { to: '/clients', label: 'Clientes', icon: Users },
  { to: '/products', label: 'Mis productos', icon: PackagePlus },
  { to: '/partes', label: 'Partes', icon: Package },
  { to: '/stats', label: 'Estadísticas', icon: ChartColumn }
] as const

function navClass({ isActive }: { isActive: boolean }): string {
  return cn(
    'flex h-12 items-center gap-3 rounded-lg px-3.5 text-base font-semibold transition-colors',
    isActive
      ? 'bg-primary-soft text-foreground shadow-[inset_3px_0_0_var(--color-brand)]'
      : 'text-foreground hover:bg-accent'
  )
}

export function Sidebar(): ReactElement {
  const navigate = useNavigate()
  const reminders = useReminderCount()
  const [showReminders, setShowReminders] = useState(false)
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-card">
      <button
        type="button"
        onClick={() => navigate('/notes')}
        title="Ir a las notas"
        aria-label="Electrónica Chentel: ir a las notas"
        className="flex h-16 cursor-pointer items-center gap-2.5 border-b border-border px-5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset"
      >
        <span className="flex size-9 items-center justify-center rounded-lg bg-brand text-brand-foreground">
          <Wrench className="size-5" aria-hidden />
        </span>
        <span className="leading-tight">
          <span className="block text-[0.7rem] font-bold tracking-[0.12em] text-muted-foreground">
            ELECTRÓNICA
          </span>
          <span className="block text-lg font-extrabold tracking-tight text-brand">CHENTEL</span>
        </span>
      </button>

      <div className="px-3 pt-4">
        <button
          type="button"
          onClick={() => navigate('/notes/new')}
          className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand text-lg font-bold text-brand-foreground shadow-sm transition-colors outline-none hover:bg-brand-hover focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <Plus className="size-6" strokeWidth={2.5} aria-hidden />
          Nueva nota
          <kbd className="ml-1 rounded border border-white/40 px-1.5 text-xs font-semibold">F2</kbd>
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Secciones">
        {navItems.map((item) => (
          <div key={item.to} className="relative">
            <NavLink to={item.to} end={item.to !== '/notes'} className={navClass}>
              <item.icon className="size-5" aria-hidden />
              {item.label}
            </NavLink>
            {/* Recordatorios: solo avisa; se mandan a mano desde la lista */}
            {item.to === '/notes' && reminders.remind > 0 && (
              <button
                type="button"
                onClick={() => setShowReminders(true)}
                title={`${reminders.remind} ${reminders.remind === 1 ? 'cliente no ha' : 'clientes no han'} pasado por su equipo listo`}
                aria-label={`Recordatorios: ${reminders.remind}`}
                className="absolute top-1/2 right-2 flex h-8 -translate-y-1/2 cursor-pointer items-center gap-1 rounded-full border border-blue-300 bg-blue-50 px-2.5 text-sm font-bold text-blue-800 transition-colors outline-none hover:bg-blue-100 focus-visible:ring-[3px] focus-visible:ring-ring/40"
              >
                <BellRing className="size-4" aria-hidden />
                {reminders.remind}
              </button>
            )}
          </div>
        ))}
      </nav>

      {showReminders && (
        <RemindersDialog
          onClose={() => {
            setShowReminders(false)
            reminders.reload()
          }}
        />
      )}

      <div className="border-t border-border p-3">
        <NavLink to="/settings" className={navClass}>
          <Settings className="size-5" aria-hidden />
          Configuración
        </NavLink>
      </div>
    </aside>
  )
}
