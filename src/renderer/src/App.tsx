import { useEffect, type ReactElement } from 'react'
import { createHashRouter, RouterProvider, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { Sidebar } from './components/layout/Sidebar'
import { Header } from './components/layout/Header'
import { AppErrorBoundary, LayoutFailed, PageFailed } from './components/layout/Failures'
import { BackupBanner } from '@/components/backup/BackupBanner'
import { UpdateBanner } from '@/components/update/UpdateBanner'
import Clients from './pages/Clients'
import ClientDetail from './pages/ClientDetail'
import Notes from './pages/Notes'
import NoteForm from './pages/NoteForm'
import NoteDetail from './pages/NoteDetail'
import Products from './pages/Products'
import Partes from './pages/Partes'
import Labels from './pages/Labels'
import Stats from './pages/Stats'
import Settings from './pages/Settings'
import { Toaster } from './components/ui/toaster'
import { SystemGate } from './components/layout/SystemGate'
import { SystemProvider } from './components/layout/SystemProvider'
import { PinProvider } from './components/admin/PinProvider'

function Layout(): ReactElement {
  const navigate = useNavigate()

  // F2 abre "Nueva nota" y F3 "Etiquetas" desde cualquier pantalla. Ctrl+F (como en todo Windows) pone el
  // cursor en el buscador de la pantalla; si la pantalla no tiene, va al de Notas.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'F2') {
        e.preventDefault()
        navigate('/notes/new')
      }
      if (e.key === 'F3') {
        e.preventDefault()
        navigate('/labels')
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
    // relative: los textos solo para lector de pantalla no se salen y no hacen otra barra de scroll
    <div className="relative flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header />
        <UpdateBanner />
        <BackupBanner />
        {/* scroll-pb: al pasar de un campo a otro, el que sigue no queda detrás de la barra fija
            de abajo ("Guardar nota"); su alto lo pone bottomBarRef */}
        <main className="relative flex flex-1 scroll-pt-4 scroll-pb-[calc(var(--bottom-bar,0px)+1rem)] overflow-auto bg-background">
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
    errorElement: <LayoutFailed />,
    children: [
      {
        // Si una pantalla falla, se dice en su lugar y el menú se queda
        errorElement: <PageFailed />,
        children: [
          { index: true, element: <Navigate to="/notes" replace /> },
          { path: 'clients', element: <Clients /> },
          { path: 'clients/:id', element: <ClientDetail /> },
          { path: 'notes', element: <Notes /> },
          { path: 'notes/new', element: <NoteForm /> },
          { path: 'notes/:id', element: <NoteDetail /> },
          { path: 'products', element: <Products /> },
          { path: 'partes', element: <Partes /> },
          { path: 'labels', element: <Labels /> },
          { path: 'stats', element: <Stats /> },
          { path: 'settings', element: <Settings /> },
          { path: '*', element: <Navigate to="/notes" replace /> }
        ]
      }
    ]
  }
])

export default function App(): ReactElement {
  return (
    <AppErrorBoundary>
      <SystemProvider>
        <SystemGate>
          <PinProvider>
            <RouterProvider router={router} />
          </PinProvider>
        </SystemGate>
      </SystemProvider>
    </AppErrorBoundary>
  )
}
