import { useEffect, useState, type ReactElement } from 'react'
import { useConfirm } from '@/hooks/use-confirm'
import { useParams, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { BadgeAlert, BadgeCheck } from 'lucide-react'
import { useLiveRefresh } from '@/lib/system'
import { api } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import type { ServiceNote } from '@/types'
import { NOTE_STATUSES } from '@/types'

const statusStyles: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200'
}

const editableStatuses = NOTE_STATUSES.filter((s) => s.value !== 'delivered')

export default function NoteDetail(): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [note, setNote] = useState<ServiceNote | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [editMode, setEditMode] = useState(false)

  // Notify panel
  const [showNotify, setShowNotify] = useState(false)
  const [notifyWorkNotes, setNotifyWorkNotes] = useState('')
  const [notifyFinalCost, setNotifyFinalCost] = useState('')
  const [notifyWhatsApp, setNotifyWhatsApp] = useState(true)
  const [resendingReceived, setResendingReceived] = useState(false)

  // Deliver panel
  const [showDeliver, setShowDeliver] = useState(false)
  const [deliverFinalCost, setDeliverFinalCost] = useState('')
  const [deliverWarrantyDays, setDeliverWarrantyDays] = useState('30')
  const [sendWhatsApp, setSendWhatsApp] = useState(true)
  const [deliverWorkNotes, setDeliverWorkNotes] = useState('')

  // Warranty creation dialog
  const [showWarrantyDialog, setShowWarrantyDialog] = useState(false)
  const [warrantyDefect, setWarrantyDefect] = useState('')

  // Delete dialog
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Edit fields
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [deviceType, setDeviceType] = useState('')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [defect, setDefect] = useState('')
  const [notes, setNotes] = useState('')
  const [workDone, setWorkDone] = useState('')
  const [estimatedCost, setEstimatedCost] = useState('')
  const [finalCost, setFinalCost] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!id) return
    api<ServiceNote>(`/service-notes/${id}`)
      .then((data) => {
        setNote(data)
        populateFields(data)
      })
      .catch(() => setError('Error al cargar la nota'))
  }, [id])

  // Si alguien cambia esta nota en la otra PC, se actualiza sola; mientras se
  // edita aquí no se tocan los campos para no borrar lo que se está escribiendo.
  useLiveRefresh(['ServiceNote', 'Client', 'Warranty', 'WhatsAppMessage'], () => {
    if (!id || editMode) return
    api<ServiceNote>(`/service-notes/${id}`)
      .then((data) => {
        setNote(data)
        populateFields(data)
      })
      .catch(() => undefined)
  })

  function populateFields(data: ServiceNote): void {
    const c =
      data.client && 'name' in data.client
        ? (data.client as { name: string; phone: string | null })
        : null
    setClientName(c?.name ?? '')
    setClientPhone(c?.phone ?? '')
    setDeviceType(data.deviceType ?? '')
    setBrand(data.brand)
    setModel(data.model ?? '')
    setSerialNumber(data.serialNumber ?? '')
    setDefect(data.defect)
    setNotes(data.notes ?? '')
    setWorkDone(data.workDone ?? '')
    setEstimatedCost(data.estimatedCost != null ? String(data.estimatedCost) : '')
    setFinalCost(data.finalCost != null ? String(data.finalCost) : '')
    setStatus(data.status)
    setDeliverFinalCost(data.finalCost != null ? String(data.finalCost) : '')
  }

  function formatDate(d: string): string {
    return new Date(d).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  function formatDateTime(d: string): string {
    return new Date(d).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  async function handleDeliver(): Promise<void> {
    if (!id) return
    const ok = await confirm({
      title: '¿Entregar el equipo?',
      description: 'Se marcará como entregado y empezará la garantía.',
      confirmLabel: 'Sí, entregar'
    })
    if (!ok) return
    setSaving(true)
    setError('')
    try {
      await api(`/service-notes/${id}/deliver`, {
        method: 'POST',
        body: JSON.stringify({
          warrantyDays: Number(deliverWarrantyDays) || 30,
          finalCost: deliverFinalCost ? Number(deliverFinalCost) : undefined,
          sendWhatsApp,
          workNotes: deliverWorkNotes || undefined
        })
      })
      const updated = await api<ServiceNote>(`/service-notes/${id}`)
      setNote(updated)
      populateFields(updated)
      setShowDeliver(false)
      setDeliverWorkNotes('')
      toast({
        title: 'Producto entregado con éxito',
        description: `Garantía de ${deliverWarrantyDays || 30} días activa`
      })
      if (sendWhatsApp) {
        toast({ title: 'Mensaje de WhatsApp enviado', description: 'Se notificará al cliente' })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al entregar')
    }
    setSaving(false)
  }

  async function handleNotify(): Promise<void> {
    if (!id) return
    setSaving(true)
    setError('')
    try {
      await api(`/service-notes/${id}/notify`, {
        method: 'POST',
        body: JSON.stringify({
          workNotes: notifyWorkNotes || undefined,
          finalCost: notifyFinalCost ? Number(notifyFinalCost) : undefined,
          sendWhatsApp: notifyWhatsApp
        })
      })
      const updated = await api<ServiceNote>(`/service-notes/${id}`)
      setNote(updated)
      populateFields(updated)
      setShowNotify(false)
      setNotifyWorkNotes('')
      toast({
        title: 'Cliente notificado',
        description: notifyWhatsApp
          ? 'Se registrará el mensaje de WhatsApp'
          : 'Cliente marcado como avisado sin WhatsApp'
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al notificar'
      toast({ title: 'Error al notificar', description: msg, variant: 'destructive' })
    }
    setSaving(false)
  }

  function cancelNotify(): void {
    setShowNotify(false)
    setNotifyWorkNotes('')
    setNotifyFinalCost('')
    setNotifyWhatsApp(true)
    setError('')
  }

  async function handleResendReceived(): Promise<void> {
    if (!id) return
    setResendingReceived(true)
    setError('')
    try {
      const result = await api<{ sent: boolean; status: string; error: string | null }>(
        `/service-notes/${id}/send-received`,
        { method: 'POST' }
      )
      if (result.sent) {
        toast({ title: 'Aviso de recibido enviado por WhatsApp' })
      } else if (result.status === 'pending') {
        toast({
          title: 'El aviso quedó pendiente',
          description: result.error ?? 'Se enviará en cuanto WhatsApp esté conectado.'
        })
      } else {
        toast({
          title: 'No se pudo enviar el aviso',
          description: result.error ?? 'Revisa el número del cliente.',
          variant: 'destructive'
        })
      }
      setNote(await api<ServiceNote>(`/service-notes/${id}`))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al reenviar el aviso'
      toast({ title: 'Error', description: msg, variant: 'destructive' })
    }
    setResendingReceived(false)
  }

  async function handleDelete(): Promise<void> {
    if (!id) return
    setDeleting(true)
    setError('')
    try {
      await api(`/service-notes/${id}`, { method: 'DELETE' })
      setShowDeleteDialog(false)
      toast({ title: 'Nota enviada a la Papelera' })
      navigate('/notes')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar'
      toast({ title: 'Error al eliminar', description: msg, variant: 'destructive' })
      setDeleting(false)
    }
  }

  async function handleSave(): Promise<void> {
    if (!id || !note) return
    setSaving(true)
    setError('')

    try {
      const c = note.client as { id?: string } | undefined
      const clientId = c?.id
      if (clientId) {
        await api(`/clients/${clientId}`, {
          method: 'PUT',
          body: JSON.stringify({ name: clientName, phone: clientPhone || null })
        })
      }

      await api(`/service-notes/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          deviceType: deviceType || null,
          brand,
          model: model || null,
          serialNumber: serialNumber || null,
          defect,
          notes: notes || null,
          workDone: workDone || null,
          estimatedCost: estimatedCost ? Number(estimatedCost) : null,
          finalCost: finalCost ? Number(finalCost) : null,
          status
        })
      })

      const updated = await api<ServiceNote>(`/service-notes/${id}`)
      setNote(updated)
      populateFields(updated)
      setEditMode(false)
      toast({ title: 'Cambios guardados correctamente' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar')
    }
    setSaving(false)
  }

  function cancelEdit(): void {
    if (note) populateFields(note)
    setEditMode(false)
  }

  function cancelDeliver(): void {
    setShowDeliver(false)
    setDeliverFinalCost('')
    setDeliverWarrantyDays('30')
    setSendWhatsApp(true)
    setDeliverWorkNotes('')
    setError('')
  }

  async function handleCreateWarranty(): Promise<void> {
    if (!id || !warrantyDefect.trim()) return
    setSaving(true)
    setError('')
    try {
      const newNote = await api<ServiceNote>(`/service-notes/${id}/warranty`, {
        method: 'POST',
        body: JSON.stringify({ defect: warrantyDefect.trim() })
      })
      setShowWarrantyDialog(false)
      toast({
        title: 'Garantía creada correctamente',
        description: `Ticket ${newNote.ticketNumber}`
      })
      navigate(`/notes/${newNote.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear la garantía')
    }
    setSaving(false)
  }

  function salidaText(): string {
    if (note?.status === 'cancelled') return '-'
    if (note?.status === 'delivered') {
      if (note.deliveredAt) return formatDateTime(note.deliveredAt)
      if (note.warranty?.startDate) return formatDateTime(note.warranty.startDate)
      return formatDateTime(note.updatedAt)
    }
    return '—'
  }

  if (error && !note) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      </div>
    )
  }

  if (!note) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
        Cargando...
      </div>
    )
  }

  const canDeliver = note.status !== 'delivered' && note.status !== 'cancelled'
  const warranty = note.warranty
  const showWarrantyIcon = note.rework

  function getWarrantyRemainingDays(endDate: string): number {
    return Math.max(
      0,
      Math.ceil((new Date(endDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-8 pt-10 pb-32">
      {confirmDialog}
      <div className="mb-4 flex items-center justify-between">
        <Button variant="ghost" className="text-sm" onClick={() => navigate('/notes')}>
          ← Volver
        </Button>
        <div className="flex items-center gap-2">
          {editMode ? (
            <>
              <Button variant="outline" className="text-sm" disabled={saving} onClick={cancelEdit}>
                Cancelar
              </Button>
              <Button className="text-sm" disabled={saving} onClick={handleSave}>
                {saving ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </>
          ) : (
            <>
              {canDeliver && (
                <Button
                  className="text-sm"
                  disabled={showDeliver || showNotify}
                  onClick={() => {
                    setShowDeliver(true)
                    setShowNotify(false)
                  }}
                >
                  Entregar
                </Button>
              )}
              {canDeliver && !note.notifiedAt && (
                <Button
                  variant="outline"
                  className="text-sm"
                  disabled={showNotify || showDeliver}
                  onClick={() => {
                    setShowNotify(true)
                    setShowDeliver(false)
                  }}
                >
                  Avisar
                </Button>
              )}
              {canDeliver && (
                <Button
                  variant="outline"
                  className="text-sm"
                  disabled={showNotify || showDeliver || resendingReceived}
                  onClick={handleResendReceived}
                >
                  {resendingReceived ? 'Reenviando...' : 'Reenviar recibido'}
                </Button>
              )}
              {note.status === 'delivered' && note.warranty?.isActive && (
                <Button
                  variant="outline"
                  className="text-sm text-amber-700 border-amber-300 hover:bg-amber-50"
                  onClick={() => {
                    setWarrantyDefect('')
                    setShowWarrantyDialog(true)
                  }}
                >
                  Crear Garantía
                </Button>
              )}
              <Button variant="outline" className="text-sm" onClick={() => setEditMode(true)}>
                Editar
              </Button>
              <Button
                variant="outline"
                className="text-sm text-red-600 border-red-200 hover:bg-red-50"
                onClick={() => setShowDeleteDialog(true)}
              >
                Eliminar
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showDeliver && (
        <div className="mb-4 rounded-xl border border-border bg-card p-6">
          <h3 className="mb-4 text-sm font-medium text-foreground">
            Entregar equipo — {note.ticketNumber}
          </h3>
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">
                Costo final (opcional)
              </label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={deliverFinalCost}
                onChange={(e) => setDeliverFinalCost(e.target.value)}
                placeholder="0.00"
                className="h-8 w-36 text-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">
                Días de garantía (opcional)
              </label>
              <Input
                type="number"
                min="1"
                value={deliverWarrantyDays}
                onChange={(e) => setDeliverWarrantyDays(e.target.value)}
                className="h-8 w-20 text-sm"
              />
            </div>
            <div className="flex items-center gap-2 pb-1">
              <Checkbox
                id="send-wp"
                checked={sendWhatsApp}
                onCheckedChange={(v) => setSendWhatsApp(v === true)}
              />
              <label htmlFor="send-wp" className="cursor-pointer text-xs text-muted-foreground">
                Enviar WhatsApp
              </label>
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">
              Trabajo realizado (opcional)
            </label>
            <textarea
              value={deliverWorkNotes}
              onChange={(e) => setDeliverWorkNotes(e.target.value)}
              placeholder="Descripción del trabajo realizado..."
              className="h-20 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none transition-colors focus:border-primary"
            />
          </div>
          <div className="mt-4 flex gap-2">
            <Button className="text-sm" disabled={saving} onClick={handleDeliver}>
              {saving ? 'Entregando...' : 'Confirmar entrega'}
            </Button>
            <Button variant="ghost" className="text-sm" disabled={saving} onClick={cancelDeliver}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {showNotify && (
        <div className="mb-4 rounded-xl border border-border bg-card p-6">
          <h3 className="mb-4 text-sm font-medium text-foreground">
            Notificar cliente — {note.ticketNumber}
          </h3>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">
                Trabajo realizado (opcional)
              </label>
              <textarea
                value={notifyWorkNotes}
                onChange={(e) => setNotifyWorkNotes(e.target.value)}
                placeholder="Descripción del trabajo realizado..."
                className="h-20 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none transition-colors focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">
                Costo final (opcional)
              </label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={notifyFinalCost}
                onChange={(e) => setNotifyFinalCost(e.target.value)}
                placeholder="0.00"
                className="h-8 w-32 text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="notify-wp"
                checked={notifyWhatsApp}
                onCheckedChange={(v) => setNotifyWhatsApp(v === true)}
              />
              <label htmlFor="notify-wp" className="cursor-pointer text-xs text-muted-foreground">
                Enviar WhatsApp al cliente
              </label>
            </div>
            <div className="flex gap-2">
              <Button className="text-sm" disabled={saving} onClick={handleNotify}>
                {saving ? 'Notificando...' : 'Avisar cliente'}
              </Button>
              <Button variant="ghost" className="text-sm" disabled={saving} onClick={cancelNotify}>
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={showWarrantyDialog} onOpenChange={setShowWarrantyDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Crear Garantía</DialogTitle>
            <DialogDescription>
              Nota original: {note?.ticketNumber} — {note?.brand} {note?.model}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-2">
            <Label>Motivo de la garantía *</Label>
            <Input
              value={warrantyDefect}
              onChange={(e) => setWarrantyDefect(e.target.value)}
              placeholder="Ej: Volvió a fallar la pantalla, se apaga sola..."
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowWarrantyDialog(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button onClick={handleCreateWarranty} disabled={!warrantyDefect.trim() || saving}>
              {saving ? 'Creando...' : 'Crear Garantía'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Mandar la nota {note?.ticketNumber} a la Papelera?</DialogTitle>
            <DialogDescription>
              Se puede recuperar desde Configuración → Papelera.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
              disabled={deleting}
            >
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Enviando…' : 'Mandar a la Papelera'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="h-6" />

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between bg-muted/20 px-6 py-3">
          <div className="flex items-center gap-3">
            <h2 className="font-mono text-lg font-semibold text-foreground">{note.ticketNumber}</h2>
            {showWarrantyIcon && (
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-700"
                title={
                  warranty?.isActive
                    ? `Trabajo registrado como garantía — garantía activa hasta ${formatDate(warranty.endDate)}`
                    : warranty
                      ? `Trabajo registrado como garantía — garantía expirada el ${formatDate(warranty.endDate)}`
                      : 'Trabajo registrado como garantía'
                }
              >
                {warranty?.isActive || !warranty ? (
                  <BadgeCheck className="h-4 w-4 text-emerald-700" />
                ) : (
                  <BadgeAlert className="h-4 w-4 text-amber-700" />
                )}
              </span>
            )}
            {editMode && note.status !== 'delivered' && (
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-36 h-7 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {editableStatuses.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {!editMode && (
            <Badge
              variant="outline"
              className={`text-xs font-medium ${statusStyles[note.status] ?? ''}`}
            >
              {NOTE_STATUSES.find((s) => s.value === note.status)?.label ?? note.status}
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-2 gap-8 px-6 py-3">
          <Field label="Cliente" editMode={editMode} value={clientName} onChange={setClientName} />
          <Field
            label="Teléfono"
            editMode={editMode}
            value={clientPhone}
            onChange={setClientPhone}
          />
        </div>

        <div className="grid grid-cols-2 gap-6 border-t border-border px-6 py-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Aparato
            </span>
            {editMode ? (
              <Input
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value)}
                placeholder="PC, Laptop, Televisión..."
                className="h-8 text-sm"
              />
            ) : (
              <span className="text-sm text-foreground">{note.deviceType ?? '—'}</span>
            )}
          </div>
          <Field label="Marca" editMode={editMode} value={brand} onChange={setBrand} />
          <Field label="Modelo (opcional)" editMode={editMode} value={model} onChange={setModel} />
          <Field
            label="Serial (opcional)"
            editMode={editMode}
            value={serialNumber}
            onChange={setSerialNumber}
          />
        </div>

        <div className="border-t border-border px-6 py-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Defecto
            </span>
            {editMode ? (
              <Input
                value={defect}
                onChange={(e) => setDefect(e.target.value)}
                className="h-8 text-sm"
              />
            ) : (
              <span className="text-sm text-foreground">{note.defect}</span>
            )}
          </div>
        </div>

        {(editMode || note.workDone) && (
          <div className="border-t border-border px-6 py-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Trabajo realizado (opcional)
              </span>
              {editMode ? (
                <textarea
                  value={workDone}
                  onChange={(e) => setWorkDone(e.target.value)}
                  placeholder="Descripción del trabajo realizado..."
                  className="h-20 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none transition-colors focus:border-primary"
                />
              ) : (
                <span className="whitespace-pre-wrap text-sm text-foreground">{note.workDone}</span>
              )}
            </div>
          </div>
        )}

        {(editMode || note.notes) && (
          <div className="border-t border-border px-6 py-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Notas adicionales (opcional)
              </span>
              {editMode ? (
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observaciones..."
                  className="h-8 text-sm"
                />
              ) : (
                <span className="text-sm text-foreground">{note.notes}</span>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-6 border-t border-border px-6 py-3">
          <Field
            label="Costo estimado (opcional)"
            editMode={editMode}
            value={estimatedCost}
            onChange={setEstimatedCost}
            type="number"
          />
          <Field
            label="Costo final (opcional)"
            editMode={editMode}
            value={finalCost}
            onChange={setFinalCost}
            type="number"
          />
        </div>

        <div className="grid grid-cols-2 gap-6 border-t border-border bg-muted/10 px-6 py-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Entrada
            </span>
            <span className="text-sm text-foreground">{formatDateTime(note.date)}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Salida
            </span>
            <span className="text-sm text-foreground">{salidaText()}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Garantía
            </span>
            <span className="text-sm text-foreground">
              {note.rework
                ? note.originalNote
                  ? 'Garantía — Original: '
                  : 'Trabajo registrado como garantía'
                : note.warranty
                  ? note.warranty.isActive
                    ? `Vigente hasta ${formatDate(note.warranty.endDate)}`
                    : `Vencida el ${formatDate(note.warranty.endDate)}`
                  : 'Sin garantía'}
              {note.originalNote && (
                <button
                  className="font-mono text-primary underline transition-colors hover:text-primary/80"
                  onClick={() => navigate(`/notes/${note.originalNote?.id}`)}
                >
                  {note.originalNote?.ticketNumber}
                </button>
              )}
            </span>
          </div>
          {note.warranty?.isActive && (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Tiempo restante
              </span>
              <span className="text-sm text-foreground">
                {getWarrantyRemainingDays(note.warranty.endDate)} día
                {getWarrantyRemainingDays(note.warranty.endDate) === 1 ? '' : 's'}
              </span>
            </div>
          )}
          {note.notifiedAt && (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Notificado
              </span>
              <span className="text-sm text-emerald-600 flex items-center gap-1">
                ✔ {formatDateTime(note.notifiedAt)}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="h-8" />

      {note.warrantyNotes && note.warrantyNotes.length > 0 && (
        <div className="mb-20 rounded-xl border border-border bg-card">
          <div className="border-b border-border px-6 py-3">
            <h3 className="text-sm font-medium text-foreground">Notas de garantía relacionadas</h3>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Ticket
                </th>
                <th className="px-6 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Defecto
                </th>
                <th className="px-6 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Estado
                </th>
                <th className="px-6 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Fecha
                </th>
              </tr>
            </thead>
            <tbody>
              {note.warrantyNotes.map((wn, i) => (
                <tr
                  key={wn.id}
                  className={`cursor-pointer border-b border-border transition-colors hover:bg-accent/30 ${
                    i === note.warrantyNotes!.length - 1 ? 'border-b-0' : ''
                  }`}
                  onClick={() => navigate(`/notes/${wn.id}`)}
                >
                  <td className="px-6 py-1.5 font-mono text-xs text-muted-foreground">
                    {wn.ticketNumber}
                  </td>
                  <td className="px-6 py-1.5 text-sm text-foreground">{wn.defect}</td>
                  <td className="px-6 py-1.5">
                    <Badge
                      variant="outline"
                      className={`text-xs font-medium ${statusStyles[wn.status] ?? ''}`}
                    >
                      {NOTE_STATUSES.find((s) => s.value === wn.status)?.label ?? wn.status}
                    </Badge>
                  </td>
                  <td className="px-6 py-1.5 text-xs text-muted-foreground">
                    {formatDate(wn.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Field({
  label,
  editMode,
  value,
  onChange,
  type,
  className
}: {
  label: string
  editMode: boolean
  value: string
  onChange: (v: string) => void
  type?: string
  className?: string
}): ReactElement {
  return (
    <div className={`flex flex-col gap-1 ${className ?? ''}`}>
      <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {editMode ? (
        <Input
          type={type ?? 'text'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 text-sm"
        />
      ) : (
        <span className="text-sm text-foreground">{value || '—'}</span>
      )}
    </div>
  )
}
