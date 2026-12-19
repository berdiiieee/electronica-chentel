import { NavLink } from 'react-router-dom'
import { Users, ClipboardList, Package, PackagePlus, Wrench } from 'lucide-react'

const navItems = [
  { to: '/notes', label: 'Notas', icon: ClipboardList },
  { to: '/clients', label: 'Clientes', icon: Users },
  { to: '/products', label: 'Mis Productos', icon: PackagePlus },
  { to: '/partes', label: 'Partes', icon: Package }
] as const

export function Sidebar() {
  return (
    <aside className="flex h-full w-56 flex-col border-r border-border bg-card">
      <div className="flex h-14 items-center border-b border-border px-6">
        <Wrench className="mr-8 h-6 w-6 text-primary" />
        <span title="Electronica Chentel" className="pl-2 text-base font-semibold tracking-tight text-primary">Electronica Chentel</span>
      </div>
      <nav className="flex-1 space-y-0.5 p-3">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to !== '/notes'}
            className={({ isActive }) =>
              [
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-accent text-primary'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-primary'
              ].join(' ')
            }
          >
            <item.icon className="h-4 w-4 text-current" />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-border p-4 text-xs text-muted-foreground">
        Taller de reparación
      </div>
    </aside>
  )
}
