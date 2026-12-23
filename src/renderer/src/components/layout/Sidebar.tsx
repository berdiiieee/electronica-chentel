import type { ReactElement } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { ClipboardList, Package, PackagePlus, Plus, Settings, Users, Wrench } from 'lucide-react'
import { cn } from '@/lib/utils'

const navItems = [
  { to: '/notes', label: 'Notas', icon: ClipboardList },
  { to: '/clients', label: 'Clientes', icon: Users },
  { to: '/products', label: 'Mis productos', icon: PackagePlus },
  { to: '/partes', label: 'Partes', icon: Package }
] as const

function navClass({ isActive }: { isActive: boolean }): string {
  return cn(
    'flex h-12 items-center gap-3 rounded-lg px-3.5 text-base font-semibold transition-colors',
    isActive ? 'bg-primary-soft text-primary' : 'text-foreground hover:bg-accent'
  )
}

export function Sidebar(): ReactElement {
  const navigate = useNavigate()
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-card">
      <button
        type="button"
        onClick={() => navigate('/notes')}
        title="Ir a las notas"
        aria-label="Electrónica Chentel: ir a las notas"
        className="flex h-16 cursor-pointer items-center gap-2.5 border-b border-border px-5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset"
      >
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Wrench className="size-5" aria-hidden />
        </span>
        <span className="leading-tight">
          <span className="block text-[0.7rem] font-bold tracking-[0.12em] text-muted-foreground">
            ELECTRÓNICA
          </span>
          <span className="block text-lg font-extrabold tracking-tight text-primary">CHENTEL</span>
        </span>
      </button>

      <div className="px-3 pt-4">
        <button
          type="button"
          onClick={() => navigate('/notes/new')}
          className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary text-lg font-bold text-primary-foreground shadow-sm transition-colors outline-none hover:bg-primary-hover focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <Plus className="size-6" strokeWidth={2.5} aria-hidden />
          Nueva nota
          <kbd className="ml-1 rounded border border-white/40 px-1.5 text-xs font-semibold">F2</kbd>
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Secciones">
        {navItems.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to !== '/notes'} className={navClass}>
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        <NavLink to="/settings" className={navClass}>
          <Settings className="size-5" aria-hidden />
          Configuración
        </NavLink>
      </div>
    </aside>
  )
}
