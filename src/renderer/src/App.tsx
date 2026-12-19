import { createBrowserRouter, RouterProvider, Navigate, Outlet } from 'react-router-dom'
import { Sidebar } from './components/layout/Sidebar'
import { Header } from './components/layout/Header'
import Clients from './pages/Clients'
import Notes from './pages/Notes'
import NoteForm from './pages/NoteForm'
import NoteDetail from './pages/NoteDetail'
import Products from './pages/Products'
import Partes from './pages/Partes'
import { Toaster } from './components/ui/toaster'

function Layout() {
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header />
        <main className="flex flex-1 overflow-auto bg-background">
          <Outlet />
          <Toaster />
        </main>
      </div>
    </div>
  )
}

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Navigate to="/notes" replace /> },
      { path: 'clients', element: <Clients /> },
      { path: 'notes', element: <Notes /> },
      { path: 'notes/new', element: <NoteForm /> },
      { path: 'notes/:id', element: <NoteDetail /> },
      { path: 'products', element: <Products /> },
      { path: 'partes', element: <Partes /> }
    ]
  }
])

export default function App() {
  return <RouterProvider router={router} />
}
