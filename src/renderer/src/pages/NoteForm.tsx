import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useBlocker } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { api } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import type { Client, DeviceTypeResponse } from '@/types'

export default function NoteForm() {
  const navigate = useNavigate()

  const [clients, setClients] = useState<Client[]>([])
  const [clientSearch, setClientSearch] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [clientOpen, setClientOpen] = useState(false)
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [saveClient, setSaveClient] = useState(true)
  const [error, setError] = useState('')

  const [deviceTypes, setDeviceTypes] = useState<DeviceTypeResponse[]>([])
  const [customDeviceTypes, setCustomDeviceTypes] = useState<string[]>([])
  const [customBrandsMap, setCustomBrandsMap] = useState<Record<string, string[]>>({})
  const [customDefectsMap, setCustomDefectsMap] = useState<Record<string, string[]>>({})
  const notesRef = useRef<HTMLDivElement>(null)
  const [notesOpen, setNotesOpen] = useState(false)
  const [deviceType, setDeviceType] = useState('')
  const [deviceOpen, setDeviceOpen] = useState(false)
  const [deviceTyped, setDeviceTyped] = useState(false)
  const deviceInputRef = useRef<HTMLInputElement>(null)
  const brandInputRef = useRef<HTMLInputElement>(null)
  const defectInputRef = useRef<HTMLInputElement>(null)
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [defect, setDefect] = useState('')
  const [estimatedCost, setEstimatedCost] = useState('')
  const [notes, setNotes] = useState('')
  const [sendWhatsApp, setSendWhatsApp] = useState(true)
  const [phoneCountry, setPhoneCountry] = useState<'mx' | 'us'>('mx')

  const clientRef = useRef<HTMLDivElement>(null)
  const deviceRef = useRef<HTMLDivElement>(null)
  const brandRef = useRef<HTMLDivElement>(null)
  const defectRef = useRef<HTMLDivElement>(null)
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const submittedRef = useRef(false)

  const [brandOpen, setBrandOpen] = useState(false)
  const [defectOpen, setDefectOpen] = useState(false)

  const contextMenuRef = useRef<HTMLDivElement>(null)
  type ContextMenuState =
    | { kind: 'deviceType'; name: string; x: number; y: number }
    | { kind: 'brand'; name: string; deviceType: string; x: number; y: number }
    | { kind: 'defect'; name: string; deviceType: string; x: number; y: number }
    | null
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null)

  // Debounced client search
  useEffect(() => {
    if (!clientSearch.trim()) {
      setClients([])
      return
    }
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      api<Client[]>(`/clients?guests=true&q=${encodeURIComponent(clientSearch)}`)
        .then(setClients)
        .catch(() => setError('Error al buscar clientes'))
    }, 300)
    return () => clearTimeout(searchTimer.current)
  }, [clientSearch])

  // Warn before leaving with unsaved data
  useEffect(() => {
    const hasData =
      clientSearch.trim() ||
      clientPhone ||
      deviceType ||
      brand ||
      model ||
      serialNumber ||
      defect ||
      notes ||
      estimatedCost

    if (!hasData || selectedClient) return

    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [
    clientSearch,
    clientPhone,
    deviceType,
    brand,
    model,
    serialNumber,
    defect,
    notes,
    estimatedCost,
    selectedClient
  ])

  // Block in-app navigation with unsaved data
  const hasData =
    clientSearch.trim() ||
    clientPhone ||
    deviceType ||
    brand ||
    model ||
    serialNumber ||
    defect ||
    notes ||
    estimatedCost
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !!hasData &&
      !submittedRef.current &&
      currentLocation.pathname !== nextLocation.pathname
  )
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    // eslint-disable-next-line no-console
    console.log('[blocker] state blocked, showing confirm')
    if (confirm('¿Descartar nota? Los datos no guardados se perderán.')) {
      blocker.proceed()
    } else {
      blocker.reset()
    }
  }, [blocker.state])

  // Fetch device types from API
  useEffect(() => {
    api<DeviceTypeResponse[]>('/device-types')
      .then((data) => {
        setDeviceTypes(data)
      })
      .catch(() =>
        toast({
          title: 'Error',
          description: 'No se pudieron cargar los tipos de aparato',
          variant: 'destructive'
        })
      )
  }, [])

  // Load custom device types from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem('chentel-custom-device-types')
      if (raw) setCustomDeviceTypes(JSON.parse(raw))
    } catch {
      setCustomDeviceTypes([])
    }
  }, [])

  // Load custom brands/defects map from localStorage
  useEffect(() => {
    try {
      const rawB = localStorage.getItem('chentel-custom-brands')
      if (rawB) setCustomBrandsMap(JSON.parse(rawB))
    } catch {}
    try {
      const rawD = localStorage.getItem('chentel-custom-defects')
      if (rawD) setCustomDefectsMap(JSON.parse(rawD))
    } catch {}
  }, [])

  const deviceNames = [...deviceTypes.map((d) => d.name), ...customDeviceTypes].filter(
    (t) => t !== 'Otro...'
  )
  const filteredDevices = deviceTyped
    ? deviceNames.filter((t) => t.toLowerCase().includes(deviceType.trim().toLowerCase()))
    : deviceNames

  // Find the selected device type details (trimmed to ignore whitespace)
  const selectedDeviceType = deviceTypes.find((d) => d.name === deviceType.trim())

  // Auto-correct typed input: check if input matches a synonym
  function handleDeviceChange(value: string) {
    const v = value.trim()
    const prev = deviceType
    setDeviceType(value)
    setDeviceTyped(true)
    setDeviceOpen(true)

    if (v && v !== prev) {
      setBrand('')
      setDefect('')
    }

    }

  const [notesSuggestions, setNotesSuggestions] = useState<string[]>([
    'Con cargador',
    'Sin cargador',
    'Con cable AC',
    'Sin cable AC',
    'Con funda/estuche'
  ])
  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const data = await api<{ id: string; text: string }[]>('/note-suggestions')
        if (!mounted) return
        setNotesSuggestions(data.map((d) => d.text))
      } catch {}
    })()
    return () => {
      mounted = false
    }
  }, [])

  const showCreateOption =
    clientSearch.trim().length > 0 &&
    !clients.some((c) => c.name.toLowerCase() === clientSearch.trim().toLowerCase())

  const handleClickOutside = useCallback((e: MouseEvent) => {
    if (contextMenuRef.current && contextMenuRef.current.contains(e.target as Node)) {
      return
    }
    if (clientRef.current && !clientRef.current.contains(e.target as Node)) {
      setClientOpen(false)
    }
    if (deviceRef.current && !deviceRef.current.contains(e.target as Node)) {
      setDeviceOpen(false)
    }
    if (brandRef.current && !brandRef.current.contains(e.target as Node)) {
      setBrandOpen(false)
    }
    if (defectRef.current && !defectRef.current.contains(e.target as Node)) {
      setDefectOpen(false)
    }
    if (notesRef.current && !notesRef.current.contains(e.target as Node)) {
      setNotesOpen(false)
    }
    if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
      setContextMenu(null)
    }
  }, [])

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [handleClickOutside])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function removeFromList(menu: NonNullable<ContextMenuState>): Promise<void> {
    setContextMenu(null)
    setDeviceOpen(false)
    setBrandOpen(false)
    setDefectOpen(false)
    if (menu.kind === 'deviceType') {
      try {
        await api(`/device-types/${encodeURIComponent(menu.name)}`, { method: 'DELETE' })
      } catch {}
      setDeviceTypes((prev) => prev.filter((d) => d.name !== menu.name))
      if (customDeviceTypes.includes(menu.name)) {
        const next = customDeviceTypes.filter((t) => t !== menu.name)
        setCustomDeviceTypes(next)
        try {
          localStorage.setItem('chentel-custom-device-types', JSON.stringify(next))
        } catch {}
      }
      setCustomBrandsMap((prev) => {
        const next = { ...prev }
        delete next[menu.name]
        try {
          localStorage.setItem('chentel-custom-brands', JSON.stringify(next))
        } catch {}
        return next
      })
      setCustomDefectsMap((prev) => {
        const next = { ...prev }
        delete next[menu.name]
        try {
          localStorage.setItem('chentel-custom-defects', JSON.stringify(next))
        } catch {}
        return next
      })
    } else if (menu.kind === 'brand') {
      try {
        await api(
          `/device-types/${encodeURIComponent(menu.deviceType)}/brands/${encodeURIComponent(menu.name)}`,
          { method: 'DELETE' }
        )
      } catch {}
      setDeviceTypes((prev) =>
        prev.map((d) =>
          d.name === menu.deviceType
            ? { ...d, brands: d.brands.filter((b) => b.name !== menu.name) }
            : d
        )
      )
      setCustomBrandsMap((prev) => {
        const key = menu.deviceType
        const existing = prev[key] || []
        if (!existing.includes(menu.name)) return prev
        const next = { ...prev, [key]: existing.filter((b) => b !== menu.name) }
        try {
          localStorage.setItem('chentel-custom-brands', JSON.stringify(next))
        } catch {}
        return next
      })
    } else {
      try {
        await api(
          `/device-types/${encodeURIComponent(menu.deviceType)}/defects/${encodeURIComponent(menu.name)}`,
          { method: 'DELETE' }
        )
      } catch {}
      setDeviceTypes((prev) =>
        prev.map((d) =>
          d.name === menu.deviceType
            ? { ...d, defects: d.defects.filter((df) => df.name !== menu.name) }
            : d
        )
      )
      setCustomDefectsMap((prev) => {
        const key = menu.deviceType
        const existing = prev[key] || []
        if (!existing.includes(menu.name)) return prev
        const next = { ...prev, [key]: existing.filter((d) => d !== menu.name) }
        try {
          localStorage.setItem('chentel-custom-defects', JSON.stringify(next))
        } catch {}
        return next
      })
    }
    toast({ title: `"${menu.name}" quitado de la lista` })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (clientPhone.trim() === "" || !deviceType || !brand || !defect) return
    const phoneDigits = clientPhone.replace(/\D/g, '')
    if (phoneDigits.length !== 10) {
      setError('El teléfono debe tener 10 dígitos')
      return
    }

    const clientName = clientSearch.trim()
    if (!selectedClient && !clientName) return

    setSubmitting(true)
    setError('')

    try {
      let clientId: string

      if (selectedClient) {
        clientId = selectedClient.id
        // Update phone if changed and client is not a guest
        if (clientPhone.trim() && clientPhone.trim() !== selectedClient.phone) {
          await api(`/clients/${selectedClient.id}`, {
            method: 'PUT',
            body: JSON.stringify({ name: selectedClient.name, phone: clientPhone.trim() })
          })
        }
      } else {
        // Check for duplicate by name first
        const dup = await api<{ duplicate: boolean; client: Client | null }>(
          `/clients/check-duplicate?name=${encodeURIComponent(clientName)}`
        )
        if (dup.duplicate && dup.client) {
          clientId = dup.client.id
        } else {
          const newClient = await api<Client>('/clients', {
            method: 'POST',
            body: JSON.stringify({
              name: clientName,
              phone: clientPhone || null,
              isGuest: !saveClient
            })
          })
          clientId = newClient.id
        }
      }

      await api('/service-notes', {
        method: 'POST',
        body: JSON.stringify({
          clientId,
          deviceType,
          brand,
          model: model || undefined,
          serialNumber: serialNumber || undefined,
          defect,
          notes: notes || undefined,
          estimatedCost: estimatedCost !== '' ? Number(estimatedCost) : undefined,
          sendWhatsApp,
          phoneCountry
        })
      })

      // Persist custom device type locally if it's new
      const trimmed = deviceType.trim()
      if (
        trimmed &&
        !deviceTypes.some((d) => d.name === trimmed) &&
        !customDeviceTypes.includes(trimmed)
      ) {
        const next = [...customDeviceTypes, trimmed]
        setCustomDeviceTypes(next)
        try {
          localStorage.setItem('chentel-custom-device-types', JSON.stringify(next))
        } catch {}
      }
      // Try to persist deviceType to server
      try {
        if (trimmed && !deviceTypes.some((d) => d.name === trimmed)) {
          await api(`/device-types`, { method: 'POST', body: JSON.stringify({ name: trimmed }) })
        }
      } catch {}
      // Persist custom brand (per deviceType) if new
      const brandTrim = brand.trim()
      const dtTrim = deviceType.trim()
      if (brandTrim && dtTrim) {
        const existing = customBrandsMap[dtTrim] || []
        const serverHas = selectedDeviceType?.brands.some((b) => b.name === brandTrim)
        if (!serverHas && !existing.includes(brandTrim)) {
          const nextMap = { ...customBrandsMap, [dtTrim]: [...existing, brandTrim] }
          setCustomBrandsMap(nextMap)
          try {
            localStorage.setItem('chentel-custom-brands', JSON.stringify(nextMap))
          } catch {}
        }
        // Try to persist brand to server
        try {
          if (!serverHas) {
            await api(`/device-types/${encodeURIComponent(dtTrim)}/brands`, {
              method: 'POST',
              body: JSON.stringify({ name: brandTrim })
            })
          }
        } catch {}
      }
      // Persist custom defect (per deviceType) if new
      const defectTrim = defect.trim()
      if (defectTrim && dtTrim) {
        const existingD = customDefectsMap[dtTrim] || []
        const serverHasD = selectedDeviceType?.defects.some((d) => d.name === defectTrim)
        if (!serverHasD && !existingD.includes(defectTrim)) {
          const nextMap = { ...customDefectsMap, [dtTrim]: [...existingD, defectTrim] }
          setCustomDefectsMap(nextMap)
          try {
            localStorage.setItem('chentel-custom-defects', JSON.stringify(nextMap))
          } catch {}
        }
        // Try to persist defect to server
        try {
          if (!serverHasD) {
            await api(`/device-types/${encodeURIComponent(dtTrim)}/defects`, {
              method: 'POST',
              body: JSON.stringify({ name: defectTrim })
            })
          }
        } catch {}
      }
      submittedRef.current = true
      toast({ title: 'Nota creada correctamente' })
      navigate('/notes')
    } catch (err) {
      submittedRef.current = false
      setError(
        err instanceof Error
          ? err.message
          : 'Error al crear la nota. Verifica los datos e intenta de nuevo.'
      )
      setSubmitting(false)
    }
  }

  function handleDeviceSelect(value: string) {
    if (value === 'Otro...') {
      setDeviceType('')
      setDeviceTyped(true)
      setDeviceOpen(false)
      setTimeout(() => deviceInputRef.current?.focus(), 50)
    } else {
      if (value !== deviceType.trim()) {
        setBrand('')
        setDefect('')
      }
      setDeviceType(value)
      setDeviceOpen(false)
    }
  }

  function handleBrandSelect(value: string) {
    if (value === 'Otro...') {
      setBrand('')
      setBrandOpen(false)
      setTimeout(() => brandInputRef.current?.focus(), 50)
    } else {
      setBrand(value)
      setBrandOpen(false)
    }
  }

  function handleDefectSelect(value: string) {
    if (value === 'Otro...') {
      setDefect('')
      setDefectOpen(false)
      setTimeout(() => defectInputRef.current?.focus(), 50)
    } else {
      setDefect(value)
      setDefectOpen(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 pt-6 pb-16">
      <h2 className="text-base font-medium text-foreground">Nueva Nota de Servicio</h2>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* === Datos del Cliente === */}
        <div>
          <p className="mb-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Datos del Cliente
          </p>
          <div className="grid grid-cols-2 gap-6">
            <div className="flex flex-col gap-2">
              <Label className="text-xs font-medium text-muted-foreground">Cliente *</Label>
              <div className="relative" ref={clientRef}>
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <Input
                      placeholder="Nombre del cliente..."
                      value={selectedClient ? selectedClient.name : clientSearch}
                      onChange={(e) => {
                        setSelectedClient(null)
                        setClientSearch(e.target.value)
                        setClientOpen(true)
                      }}
                      onFocus={() => {
                        if (!selectedClient) setClientOpen(true)
                      }}
                    />
                  </div>
                  {selectedClient && (
                    <button
                      type="button"
                      className="flex shrink-0 items-center justify-center rounded-lg border border-border px-3 text-sm text-muted-foreground transition-colors hover:bg-accent"
                      title="Quitar cliente seleccionado"
                      onClick={() => {
                        setSelectedClient(null)
                        setClientPhone('')
                        setClientSearch('')
                      }}
                    >
                      ×
                    </button>
                  )}
                  <div className="flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-muted-foreground">
                    <Checkbox
                      id="save-client"
                      checked={saveClient}
                      onCheckedChange={(v) => setSaveClient(v === true)}
                    />
                    <label htmlFor="save-client" className="cursor-pointer text-xs">
                      Registrarlo
                    </label>
                  </div>
                </div>
                {clientOpen && (
                    <div className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-border bg-card shadow-lg">
                      {clients.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="flex w-full items-center px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
                          onClick={() => {
                            setSelectedClient(c)
                            setClientPhone(c.phone ?? '')
                            setClientOpen(false)
                            setClientSearch('')
                          }}
                        >
                          <span className="font-medium text-foreground">{c.name}</span>
                          {c.phone && (
                            <span className="ml-auto pl-3 text-xs text-muted-foreground">
                              {c.phone}
                            </span>
                          )}
                        </button>
                      ))}
                      {showCreateOption && (
                        <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                          Cliente nuevo — se creará al guardar la nota
                        </div>
                      )}
                      {clients.length === 0 && !showCreateOption && null}
                    </div>
                  )}
                </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label className="text-xs font-medium text-muted-foreground">Teléfono *</Label>
              <Input
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="555-0101"
                
              />
            </div>
          </div>
        </div>

        <hr className="border-border" />

        {/* === Datos del Equipo === */}
        <div>
          <p className="mb-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Datos del Equipo
          </p>
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-6">
              <div className="flex flex-col gap-2">
                <Label className="text-xs font-medium text-muted-foreground">Tipo de aparato *</Label>
                <div className="relative" ref={deviceRef}>
                  <Input
                    ref={deviceInputRef}
                    placeholder="PC, Laptop, Televisión..."
                    value={deviceType}
                    
                    onChange={(e) => handleDeviceChange(e.target.value)}
                    onFocus={() => {
                      setDeviceTyped(false)
                      setDeviceOpen(true)
                    }}
                  />
                  {deviceOpen && (
                    <div className="absolute z-10 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-border bg-card shadow-lg">
                      {filteredDevices.map((t) => (
                        <button
                          key={t}
                          type="button"
                          className="flex w-full items-center px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
                          onClick={() => handleDeviceSelect(t)}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            setContextMenu({ kind: 'deviceType', name: t, x: e.clientX, y: e.clientY })
                          }}
                        >
                          {t}
                        </button>
                      ))}
                      <div className="border-t border-border">
                        <button
                          type="button"
                          className="flex w-full items-center px-3 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent"
                          onClick={() => handleDeviceSelect('Otro...')}
                        >
                          Otro...
                        </button>
                      </div>
                      {deviceTyped && deviceType && !deviceNames.includes(deviceType.trim()) && (
                        <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                          Se registrará como &quot;{deviceType}&quot;
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Label className="text-xs font-medium text-muted-foreground">Marca *</Label>
                <div className="relative" ref={brandRef}>
                  <Input
                    ref={brandInputRef}
                    required
                    value={brand}
                    onChange={(e) => {
                      setBrand(e.target.value)
                      setBrandOpen(true)
                    }}
                    onFocus={() => setBrandOpen(true)}
                    placeholder="Dell, Samsung, LG..."
                    
                  />
                  {brandOpen && (
                      <div className="absolute z-10 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-border bg-card shadow-lg">
                        {(() => {
                          const server = (selectedDeviceType?.brands || []).map((b) => b.name)
                          const custom = customBrandsMap[deviceType.trim()] || []
                          const all = Array.from(new Set([...server, ...custom]))
                          const list = all
                            .filter((name) => name.toLowerCase().includes(brand.trim().toLowerCase()))
                            .slice(0, 40)
                          return list.map((name) => (
                            <button
                              key={name}
                              type="button"
                              className="flex w-full items-center px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
                              onClick={() => handleBrandSelect(name)}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                setContextMenu({
                                  kind: 'brand',
                                  name,
                                  deviceType: deviceType.trim(),
                                  x: e.clientX,
                                  y: e.clientY
                                })
                              }}
                            >
                              {name}
                            </button>
                          ))
                        })()}
                        {brand &&
                          !(
                            (selectedDeviceType?.brands || []).some((b) => b.name === brand) ||
                            (customBrandsMap[deviceType.trim()] || []).includes(brand)
                          ) && (
                            <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                              Se registrará como &quot;{brand}&quot;
                            </div>
                          )}
                        <div className="border-t border-border">
                          <button
                            type="button"
                            className="flex w-full items-center px-3 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent"
                            onClick={() => handleBrandSelect('Otro...')}
                          >
                            Otro...
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div className="flex flex-col gap-2">
                <Label className="text-xs font-medium text-muted-foreground">Modelo (opcional)</Label>
                <Input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="XPS 15, Galaxy S24..."
                  
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label className="text-xs font-medium text-muted-foreground">Serie (opcional)</Label>
                <Input
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="SN-12345..."
                  
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-medium text-muted-foreground">Defecto / Falla *</Label>
              <div className="relative" ref={defectRef}>
                <Input
                  ref={defectInputRef}
                  required
                  value={defect}
                  onChange={(e) => {
                    setDefect(e.target.value)
                    setDefectOpen(true)
                  }}
                  onFocus={() => setDefectOpen(true)}
                  placeholder="No enciende, pantalla rota, no carga..."
                  
                />
                {defectOpen && (
                    <div className="absolute z-10 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-border bg-card shadow-lg">
                      {(() => {
                        const server = (selectedDeviceType?.defects || []).map((d) => d.name)
                        const custom = customDefectsMap[deviceType.trim()] || []
                        const all = Array.from(new Set([...server, ...custom]))
                        const list = all
                          .filter((name) => name.toLowerCase().includes(defect.trim().toLowerCase()))
                          .slice(0, 40)
                        return list.map((name) => (
                          <button
                            key={name}
                            type="button"
                            className="flex w-full items-center px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
                            onClick={() => handleDefectSelect(name)}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              setContextMenu({
                                kind: 'defect',
                                name,
                                deviceType: deviceType.trim(),
                                x: e.clientX,
                                y: e.clientY
                              })
                            }}
                          >
                            {name}
                          </button>
                        ))
                      })()}
                      {defect &&
                        !(
                          (selectedDeviceType?.defects || []).some((d) => d.name === defect) ||
                          (customDefectsMap[deviceType.trim()] || []).includes(defect)
                        ) && (
                          <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                            Se registrará como &quot;{defect}&quot;
                          </div>
                        )}
                      <div className="border-t border-border">
                        <button
                          type="button"
                          className="flex w-full items-center px-3 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent"
                          onClick={() => handleDefectSelect('Otro...')}
                        >
                          Otro...
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-medium text-muted-foreground">
                Notas adicionales (opcional)
              </Label>
              <div className="relative" ref={notesRef}>
                <Input
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value)
                    setNotesOpen(true)
                  }}
                  onFocus={() => setNotesOpen(true)}
                  placeholder="Observaciones del cliente, diagnóstico inicial..."
                  
                />
                {notesOpen && (
                  <div className="absolute z-10 mt-1 max-h-40 w-full overflow-auto rounded-lg border border-border bg-card shadow-lg">
                    {notesSuggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="flex w-full items-center px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
                        onClick={async () => {
                          const already = notes.split(',').map((t) => t.trim())
                          if (!already.includes(s)) {
                            setNotes((prev) => (prev ? `${prev.trim()}, ${s}` : s))
                            try {
                              await api(`/note-suggestions`, {
                                method: 'POST',
                                body: JSON.stringify({ text: s })
                              })
                            } catch {}
                          }
                          setNotesOpen(false)
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <hr className="border-border" />

        {/* === Costo === */}
        <div className="flex items-end gap-4">
          <div className="flex flex-col gap-2">
            <Label className="text-xs font-medium text-muted-foreground">
              Costo estimado / Revisión (opcional)
            </Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={estimatedCost}
              onChange={(e) => setEstimatedCost(e.target.value)}
              placeholder="0.00"
              className="max-w-[200px]"
            />
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
            <Checkbox
              id="send-whatsapp"
              checked={sendWhatsApp}
              onCheckedChange={(v) => setSendWhatsApp(v === true)}
            />
            <label htmlFor="send-whatsapp" className="cursor-pointer text-xs">
              Avisar por WhatsApp al recibir
            </label>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
            <Checkbox
              id="phone-country-mx"
              checked={phoneCountry === 'mx'}
              onCheckedChange={(v) => v && setPhoneCountry('mx')}
            />
            <label htmlFor="phone-country-mx" className="cursor-pointer text-xs">
              México +52
            </label>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
            <Checkbox
              id="phone-country-us"
              checked={phoneCountry === 'us'}
              onCheckedChange={(v) => v && setPhoneCountry('us')}
            />
            <label htmlFor="phone-country-us" className="cursor-pointer text-xs">
              EE. UU. +1
            </label>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <Button
            type="submit"
            disabled={
              submitting ||
              clientPhone.trim() === "" ||
              !deviceType ||
              !brand ||
              !defect ||
              (!selectedClient && !clientSearch.trim())
            }
            className="text-sm"
          >
            {submitting ? 'Creando...' : 'Crear Nota'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              navigate('/notes')
            }}
            className="text-sm"
          >
            Cancelar
          </Button>
        </div>
      </form>

      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="fixed z-50 min-w-[180px] rounded-lg border border-border bg-card p-1 shadow-lg"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            type="button"
            className="flex w-full items-center rounded px-3 py-2 text-left text-sm text-red-600 transition-colors hover:bg-accent"
            onClick={() => removeFromList(contextMenu)}
          >
            Quitar de la lista
          </button>
        </div>
      )}
    </div>
  )
}
