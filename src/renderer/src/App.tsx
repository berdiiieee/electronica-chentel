import { useEffect, type ReactElement } from 'react'
import { createHashRouter, RouterProvider, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { Sidebar } from './components/layout/Sidebar'
import { Header } from './components/layout/Header'
import { BackupBanner } from '@/components/backup/BackupBanner'
import { UpdateBanner } from '@/components/update/UpdateBanner'
import Clients from './pages/Clients'
import ClientDetail from './pages/ClientDetail'
import Notes from './pages/Notes'
import NoteForm from './pages/NoteForm'
import NoteDetail from './pages/NoteDetail'
import Products from './pages/Products'
import Partes from './pages/Partes'
import Stats from './pages/Stats'
import Settings from './pages/Settings'
import { Toaster } from './components/ui/toaster'
import { SystemGate } from './components/layout/SystemGate'
import { SystemProvider } from './components/layout/SystemProvider'
import { PinProvider } from './components/admin/PinProvider'

function Layout(): ReactElement {
  const navigate = useNavigate()

  // F2 abre "Nueva nota" desde cualquier pantalla. Ctrl+F (como en todo Windows) pone el
  // cursor en el buscador de la pantalla; si la pantalla no tiene, va al de Notas.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'F2') {
        e.preventDefault()
        navigate('/notes/new')
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        const box = document.querySelector<HTMLInputElement>('main input[aria-label^="Buscar"]')
        if (box) {
          box.focus()
          box.select()
        } else navigate('/notes')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header />
        <UpdateBanner />
        <BackupBanner />
        <main className="flex flex-1 overflow-auto bg-background">
          <Outlet />
          <Toaster />
        </main>
      </div>
    </div>
  )
}

// Hash router: funciona igual en desarrollo y en la app instalada (file://)
const router = createHashRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Navigate to="/notes" replace /> },
      { path: 'clients', element: <Clients /> },
      { path: 'clients/:id', element: <ClientDetail /> },
      { path: 'notes', element: <Notes /> },
      { path: 'notes/new', element: <NoteForm /> },
      { path: 'notes/:id', element: <NoteDetail /> },
      { path: 'products', element: <Products /> },
      { path: 'partes', element: <Partes /> },
      { path: 'stats', element: <Stats /> },
      { path: 'settings', element: <Settings /> }
    ]
  }
])

export default function App(): ReactElement {
  return (
    <SystemProvider>
      <SystemGate>
        <PinProvider>
          <RouterProvider router={router} />
        </PinProvider>
      </SystemGate>
    </SystemProvider>
  )
}
