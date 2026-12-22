import type { ReactElement } from 'react'
import { useLocation } from 'react-router-dom'
import { WhatsAppStatus } from './WhatsAppStatus'

const pageTitles: Record<string, string> = {
  '/clients': 'Clientes',
  '/notes': 'Notas de servicio',
  '/notes/new': 'Nueva nota',
  '/products': 'Mis productos',
  '/partes': 'Partes',
  '/settings': 'Configuración'
}

export function Header(): ReactElement {
  const { pathname } = useLocation()
  let title = pageTitles[pathname]
  if (!title && /^\/notes\/.+/.test(pathname)) title = 'Detalle de nota'
  title ??= 'Electrónica Chentel'

  return (
    <header className="flex h-16 shrink-0 items-center border-b border-border bg-card px-8">
      <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
      <div className="ml-auto">
        <WhatsAppStatus />
      </div>
    </header>
  )
}
