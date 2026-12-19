import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { WhatsAppStatus } from './WhatsAppStatus'

const pageTitles: Record<string, string> = {
  '/clients': 'Clientes',
  '/notes': 'Notas de Servicio',
  '/notes/new': 'Nueva Nota',
  '/products': 'Mis Productos',
  '/partes': 'Partes'
}

export function Header() {
  const location = useLocation()
  let title = pageTitles[location.pathname]
  if (!title && /^\/notes\/.+/.test(location.pathname)) {
    title = 'Detalle de Nota'
  }
  title ??= 'Electronica Chentel'

  const navigate = useNavigate()
  const showBack = /^\/notes\/./.test(location.pathname) || location.pathname === '/notes/new'

  return (
    <header className="flex h-14 items-center border-b border-border bg-card px-6">
      <div className="flex items-center gap-3">
        {showBack ? (
          <button
            type="button"
            onClick={() => navigate('/notes')}
            className="-ml-1 mr-2 inline-flex items-center justify-center rounded-md p-1 text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        ) : null}
        <h1 className="text-base font-medium tracking-tight text-foreground">{title}</h1>
      </div>
      <div className="ml-auto">
        <WhatsAppStatus />
      </div>
    </header>
  )
}
