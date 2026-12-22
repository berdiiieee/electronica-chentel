import { useEffect, useState, useRef, type ReactElement } from 'react'
import { useConfirm } from '@/hooks/use-confirm'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useLiveRefresh } from '@/lib/system'
import { api } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import type { Client } from '@/types'

export default function Clients(): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const [clients, setClients] = useState<Client[]>([])
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    client: Client
  } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const searchTimer = useRef<number | null>(null)
  // Se recarga sola si cambian los datos (en esta PC o en la otra)
  const [liveKey, setLiveKey] = useState(0)
  const silentReload = useRef(false)
  useLiveRefresh(['Client', 'ServiceNote'], () => {
    silentReload.current = true
    setLiveKey((k) => k + 1)
  })

  // Close context menu on click outside
  useEffect(() => {
    if (!contextMenu) return
    const close = (): void => setContextMenu(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [contextMenu])

  useEffect(() => {
    if (searchTimer.current) {
      clearTimeout(searchTimer.current)
    }
    searchTimer.current = window.setTimeout(() => {
      setError('')
      // Las recargas en vivo no muestran "Cargando…" (evita parpadeos)
      if (!silentReload.current) setLoading(true)
      silentReload.current = false
      api<Client[]>(`/clients${search ? `?q=${encodeURIComponent(search)}` : ''}`, { retry: 2 })
        .then(setClients)
        .catch((err) => {
          console.error('Clients load error:', err)
          setError(err instanceof Error ? err.message : 'Error al cargar clientes')
        })
        .finally(() => setLoading(false))
    }, 300)
    return () => {
      if (searchTimer.current) {
        clearTimeout(searchTimer.current)
        searchTimer.current = null
      }
    }
  }, [search, liveKey])

  async function handleCreate(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setError('')
    const digits = phone.replace(/\D/g, '')
    if (digits.length !== 10) {
      setError('El teléfono debe tener 10 dígitos')
      return
    }
    try {
      const client = await api<Client>('/clients', {
        method: 'POST',
        body: JSON.stringify({ name, phone: digits })
      })
      setClients((prev) => [client, ...prev])
      setName('')
      setPhone('')
      setShowForm(false)
      toast({ title: 'Cliente creado correctamente' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear el cliente')
    }
  }

  async function handleDelete(client: Client): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar a ${client.name} a la Papelera?`,
      description: 'Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    setDeleting(true)
    try {
      await api(`/clients/${client.id}`, { method: 'DELETE' })
      setClients((prev) => prev.filter((c) => c.id !== client.id))
      setContextMenu(null)
      toast({ title: 'Cliente enviado a la Papelera' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar el cliente'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
    setDeleting(false)
  }

  return (
    <div className="flex flex-1 flex-col gap-5 px-6 pt-6 pb-16">
      {confirmDialog}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="relative">
          <Input
            placeholder="Buscar cliente..."
            className="w-72 pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <svg
            className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
        <Button onClick={() => setShowForm(!showForm)} className="text-sm">
          {showForm ? 'Cancelar' : 'Nuevo Cliente'}
        </Button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-5"
        >
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">Nombre</label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Juan Pérez"
              className="w-56"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">Teléfono *</label>
            <Input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="5550101234"
              inputMode="numeric"
              pattern="[0-9]{10}"
              maxLength={10}
              title="Ingresa 10 dígitos"
              className="w-44"
            />
          </div>
          <Button type="submit" className="text-sm">
            Guardar
          </Button>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Nombre
              </th>
              <th className="px-5 py-3.5 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Teléfono
              </th>
            </tr>
          </thead>
          <tbody>
            {clients.map((c, i) => (
              <tr
                key={c.id}
                className={`border-b border-border transition-colors hover:bg-accent/30 ${
                  i === clients.length - 1 ? 'border-b-0' : ''
                }`}
                onContextMenu={(e) => {
                  e.preventDefault()
                  const x = Math.min(e.clientX, window.innerWidth - 180)
                  const y = Math.min(e.clientY, window.innerHeight - 80)
                  setContextMenu({ x, y, client: c })
                }}
              >
                <td className="px-5 py-3.5 text-sm font-medium text-foreground">{c.name}</td>
                <td className="px-5 py-3.5 text-sm text-muted-foreground">{c.phone ?? '—'}</td>
              </tr>
            ))}
            {loading ? (
              <tr>
                <td colSpan={2} className="px-5 py-12 text-center text-sm text-muted-foreground">
                  Cargando...
                </td>
              </tr>
            ) : clients.length === 0 ? (
              <tr>
                <td colSpan={2} className="px-5 py-12 text-center text-sm text-muted-foreground">
                  No hay clientes registrados
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {contextMenu && (
        <div
          className="fixed z-50 min-w-40 rounded-lg border border-border bg-card py-1 shadow-xl"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            type="button"
            className="flex w-full items-center px-3 py-2 text-left text-sm text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
            disabled={deleting}
            onClick={() => handleDelete(contextMenu.client)}
          >
            {deleting ? 'Eliminando...' : 'Eliminar cliente'}
          </button>
        </div>
      )}
    </div>
  )
}
