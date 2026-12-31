import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  BellRing,
  HandCoins,
  MessageCircle,
  MoreHorizontal,
  PackageCheck,
  Printer,
  Send,
  Trash2
} from 'lucide-react'
import { LoadError } from '@/components/common/LoadError'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { StatusBadge } from '@/components/common/StatusBadge'
import { ContactPhone } from '@/components/notes/ContactPhone'
import { ItemNotice } from '@/components/notes/ItemNotice'
import { ManualMessageDialog } from '@/components/notes/ManualMessage'
import { ItemCard, type ItemAction, type ItemEdit } from '@/components/notes/ItemCard'
import {
  CancelItemDialog,
  DeliverDialog,
  DepositDialog,
  KeepDialog,
  LabelsDialog,
  ReadyDialog,
  UnrepairableDialog,
  WarrantyDialog,
  type DeliverInput,
  type KeepInput,
  type ReadyInput,
  type WarrantyInput
} from '@/components/notes/NoteDialogs'
import { MessagesHistory } from '@/components/notes/MessagesHistory'
import { useConfirm } from '@/hooks/use-confirm'
import { useLeaveGuard } from '@/hooks/use-leave-guard'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { useBreadcrumb } from '@/lib/breadcrumb'
import { GO_BACK } from '@/lib/list-place'
import { useLiveRefresh } from '@/lib/system'
import { formatDate, formatDateTime, formatMoney, joinEs } from '@/lib/format'
import { codeOf, daysSince, deviceLabel, isItemClosed, isItemWaitingPickup } from '@/lib/notes'
import { contactPhone, noticeOf } from '@/lib/messages'
import {
  getLastRepairerId,
  getLastTechnicianId,
  setLastRepairerId,
  setLastTechnicianId
} from '@/lib/preferences'
import { usePrintKey } from '@/lib/shortcuts'
import type { AppSettings, NoteItem, ServiceNote, Technician } from '@/types'
import { MENU_ITEM } from '@/components/common/menu'
import { pageClass } from '@/components/layout/page-layout'
import { PageLoading } from '@/components/layout/PageLoading'

type Dialog =
  | { kind: 'ready'; item: NoteItem }
  | { kind: 'unrepairable'; item: NoteItem; declined: boolean }
  | { kind: 'cancel'; item: NoteItem }
  | { kind: 'deliver'; preselect: string[] }
  | { kind: 'warranty'; item: NoteItem }
  | { kind: 'labels'; itemIds: string[] | null }
  | { kind: 'keep'; item: NoteItem }
  | { kind: 'deposit' }
  | { kind: 'manual-message' }
  | null

const money = (v: string): number | null => (v.trim() === '' ? null : Number(v))

/** "Avisar que ID-1012-A está listo", "Avisar que no tuvo arreglo"… */
function notifyLabel(note: ServiceNote, items: NoteItem[]): string {
  const which = items.length === 1 && note.items.length > 1 ? `${codeOf(note, items[0])} ` : ''
  if (items.every((i) => i.status === 'completed')) return `Avisar que ${which}está listo`
  if (items.every((i) => i.status === 'unrepairable'))
    return items.some((i) => i.declined)
      ? `Avisar que ${which}lo espera sin reparar`
      : `Avisar que ${which}no tuvo arreglo`
  return 'Avisar que ya puede pasar'
}

export default function NoteDetail(): ReactElement {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  // Recién creada por garantía: se abre su etiqueta
  const askLabels = !!(useLocation().state as { printLabels?: boolean } | null)?.printLabels
  const [confirmDialog, confirm] = useConfirm()
  const [note, setNote] = useState<ServiceNote | null>(null)
  useBreadcrumb(note && [{ label: 'Notas', to: '/notes' }, { label: note.ticketNumber }])
  const [error, setError] = useState('')
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [warrantyDays, setWarrantyDays] = useState(30)
  const [reminderDays, setReminderDays] = useState(7)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState(false)
  // Mientras se edita un aparato no se recarga encima de lo que se escribe
  const [editing, setEditing] = useState<string[]>([])
  const editingItem = note?.items.find((i) => editing.includes(i.id))
  // Aparatos con cambios sin guardar: se pregunta antes de salir
  const unsaved = useRef(new Set<string>())
  const onUnsaved = useCallback((itemId: string, on: boolean): void => {
    if (on) unsaved.current.add(itemId)
    else unsaved.current.delete(itemId)
  }, [])
  const leaveDialog = useLeaveGuard(() => unsaved.current.size > 0)

  const load = useCallback((): void => {
    if (!id) return
    api<ServiceNote>(`/service-notes/${id}`)
      .then((n) => {
        setNote(n)
        setError('')
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'No se pudo cargar la nota'))
  }, [id])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  useEffect(() => {
    api<Technician[]>('/technicians')
      .then(setTechnicians)
      .catch(() => undefined)
    api<AppSettings>('/settings')
      .then((s) => {
        setWarrantyDays(s.warrantyDays)
        setReminderDays(s.reminderDays ?? 7)
      })
      .catch(() => undefined)
  }, [])

  useLiveRefresh(
    ['ServiceNote', 'NoteItem', 'Client', 'Warranty', 'WhatsAppMessage', 'Technician'],
    () => {
      if (!editingItem) load()
    }
  )
  usePrintKey(() => setDialog({ kind: 'labels', itemIds: null }))

  /** Llama al servidor, muestra el error si falla y actualiza la nota. */
  async function run<T>(fn: () => Promise<T>, failTitle: string): Promise<T | null> {
    setBusy(true)
    try {
      return await fn()
    } catch (err) {
      toast({
        title: failTitle,
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
      return null
    } finally {
      setBusy(false)
    }
  }

  if (error && !note) {
    return (
      <div className={pageClass('detail')}>
        <LoadError
          error={error}
          onRetry={() => {
            setError('')
            load()
          }}
        />
      </div>
    )
  }
  if (!note) {
    return <PageLoading text="Cargando nota…" />
  }

  const current = note
  const multi = current.items.length > 1
  const waiting = current.items.filter(isItemWaitingPickup)
  const toNotify = waiting.filter((i) => !i.notifiedAt)
  const phone = contactPhone(current)
  const hasPhone = !!phone
  const anyOpen = current.items.some((i) => !isItemClosed(i))
  const open = current.items.filter((i) => !isItemClosed(i))
  // "Entregar todo": varios aparatos y todos ya esperan al cliente
  const allWaiting = open.length > 1 && open.every(isItemWaitingPickup)
  // Recordatorio: ya se le avisó y lleva días sin venir (nunca se manda solo)
  const notified = waiting.filter((i) => i.notifiedAt || i.remindedAt)
  const lastNotice = notified
    .map((i) => i.remindedAt ?? i.readyAt ?? i.notifiedAt)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1)
  const remindDue = hasPhone && !!lastNotice && daysSince(lastNotice) >= reminderDays
  const canRemind = hasPhone && notified.length > 0 && toNotify.length === 0
  const deposit = current.deposit != null ? Number(current.deposit) : 0
  const canReturnDeposit = deposit > 0 && !current.depositUsedAt && !anyOpen
  // El botón de F9: guardar lo que se está editando, entregar todos los listos o el siguiente paso
  const deliverAll = !editingItem && waiting.length > 1
  const mainItem = editingItem ?? (deliverAll ? undefined : open[0])

  /* ---------------- acciones ---------------- */

  async function itemAction(item: NoteItem, action: ItemAction): Promise<void> {
    const code = codeOf(current, item)
    switch (action) {
      case 'ready':
        setDialog({ kind: 'ready', item })
        return
      case 'deliver':
        setDialog({
          kind: 'deliver',
          // Desde un aparato: ese; si hay más listos, también se ofrecen marcados
          preselect: [item.id, ...waiting.filter((w) => w.id !== item.id).map((w) => w.id)]
        })
        return
      case 'labels':
        setDialog({ kind: 'labels', itemIds: [item.id] })
        return
      case 'warranty':
        setDialog({ kind: 'warranty', item })
        return
      case 'keep':
        setDialog({ kind: 'keep', item })
        return
      case 'unrepairable':
      case 'declined':
        setDialog({ kind: 'unrepairable', item, declined: action === 'declined' })
        return
      case 'cancel':
        setDialog({ kind: 'cancel', item })
        return
      case 'undo-deliver':
        await askUndoDeliver(item)
        return
      case 'back-to-shop': {
        const ok = await confirm({
          title: `¿Regresar ${code} al taller?`,
          description:
            item.status === 'abandoned'
              ? 'Vuelve a "En taller" (por ejemplo, si el cliente sí vino). Si se pasó a Mis productos, quítalo de ahí.'
              : `Vuelve a "En taller" para seguir trabajando en él.${
                  current.depositReturned
                    ? ' El anticipo ya se le regresó: si vuelve a dejar, anótalo.'
                    : ''
                }`,
          confirmLabel: 'Regresar al taller'
        })
        if (!ok) return
        const updated = await run(
          () =>
            api<ServiceNote>(`/service-notes/${current.id}/items/${item.id}`, {
              method: 'PUT',
              body: JSON.stringify({ status: 'pending' })
            }),
          'No se pudo cambiar el estado'
        )
        if (!updated) return
        setNote(updated)
        // Que se note que sí se hizo (antes solo cambiaba la tarjeta)
        toast({ title: `${code} regresó al taller` })
        return
      }
      case 'remove': {
        const ok = await confirm({
          title: `¿Quitar ${code} de la nota?`,
          description: `${deviceLabel(item)} se borra de esta nota. Si fue un error de captura, está bien; si el cliente se lo llevó, mejor usa "Entregar".`,
          confirmLabel: 'Quitar aparato',
          destructive: true
        })
        if (!ok) return
        const updated = await run(
          () =>
            api<ServiceNote>(`/service-notes/${current.id}/items/${item.id}`, { method: 'DELETE' }),
          'No se pudo quitar el aparato'
        )
        if (updated) {
          setNote(updated)
          toast({ title: `Se quitó ${code}` })
        }
      }
    }
  }

  async function saveItem(item: NoteItem, patch: Partial<ItemEdit>): Promise<boolean> {
    const body: Record<string, unknown> = { ...patch }
    if ('estimatedCost' in patch) body.estimatedCost = money(patch.estimatedCost ?? '')
    if ('finalCost' in patch) body.finalCost = money(patch.finalCost ?? '')
    const updated = await run(
      () =>
        api<ServiceNote>(`/service-notes/${current.id}/items/${item.id}`, {
          method: 'PUT',
          body: JSON.stringify(body)
        }),
      'No se guardaron los cambios'
    )
    if (!updated) return false
    setNote(updated)
    toast({ title: 'Cambios guardados' })
    return true
  }

  async function markReady(item: NoteItem, input: ReadyInput): Promise<void> {
    const updated = await run(
      () =>
        api<ServiceNote>(`/service-notes/${current.id}/items/${item.id}/ready`, {
          method: 'POST',
          body: JSON.stringify({
            workNotes: input.workNotes.trim() || undefined,
            finalCost: money(input.finalCost),
            repairedById: input.repairedById ?? undefined,
            sendWhatsApp: input.sendWhatsApp
          })
        }),
      'No se pudo marcar como listo'
    )
    if (!updated) return
    if (input.repairedById) setLastRepairerId(input.repairedById)
    setNote(updated)
    setDialog(null)
    toast({
      title: `${codeOf(updated, item)} listo para entregar`,
      description: input.sendWhatsApp
        ? 'Aviso en camino por WhatsApp; el resultado aparece abajo, en Mensajes.'
        : undefined
    })
  }

  async function cancelItem(item: NoteItem, depositReturned: boolean): Promise<void> {
    const updated = await run(
      () =>
        api<ServiceNote>(`/service-notes/${current.id}/items/${item.id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: 'cancelled', depositReturned })
        }),
      'No se pudo cancelar'
    )
    if (!updated) return
    setNote(updated)
    setDialog(null)
    toast({
      title: `${codeOf(updated, item)} quedó cancelado`,
      description: depositReturned
        ? `Se le regresó el anticipo de ${formatMoney(deposit)}.`
        : undefined
    })
  }

  async function markDepositReturned(): Promise<void> {
    const ok = await confirm({
      title: `¿Ya se le regresó el anticipo de ${formatMoney(deposit)}?`,
      description: 'Hoy se resta de lo cobrado y la nota lo dice.',
      confirmLabel: 'Sí, ya se le regresó',
      cancelLabel: 'Todavía no'
    })
    if (!ok) return
    const updated = await run(
      () => api<ServiceNote>(`/service-notes/${current.id}/deposit/returned`, { method: 'POST' }),
      'No se guardó'
    )
    if (!updated) return
    setNote(updated)
    toast({ title: 'Quedó anotado: ya se le regresó el anticipo' })
  }

  /** Un día después ya no hay "Deshacer": se pregunta, y se dice qué va a pasar */
  async function askUndoDeliver(item: NoteItem): Promise<void> {
    const at = new Date(item.deliveredAt ?? 0).getTime()
    const told = (current.whatsappMessages ?? []).some((m) => {
      const after = new Date(m.createdAt).getTime() - at
      return m.kind === 'delivered' && m.status === 'sent' && after >= 0 && after <= 60_000
    })
    const unrepaired = item.status === 'unrepairable'
    const ok = await confirm({
      title: `¿${codeOf(current, item)} no se ha entregado?`,
      description: [
        unrepaired
          ? 'Vuelve a quedar esperando a que lo recojan.'
          : 'Vuelve a donde estaba, se quita su garantía y deja de contar como cobrado. El precio se conserva.',
        current.depositUsedAt &&
          current.depositUsedAt === item.deliveredAt &&
          'Si no se llevó nada más ese día, también vuelve el anticipo.',
        told && 'Al cliente ya le llegó el WhatsApp de entregado: avísale.'
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: 'Sí, fue un error'
    })
    if (ok) await undoDeliver([item.id])
  }

  async function undoDeliver(itemIds: string[]): Promise<void> {
    const res = await run(
      () =>
        api<{ note: ServiceNote; alreadyNotified: boolean }>(
          `/service-notes/${current.id}/undo-deliver`,
          { method: 'POST', body: JSON.stringify({ itemIds }) }
        ),
      'No se pudo corregir la entrega'
    )
    if (!res) return
    setNote((n) => (n?.id === res.note.id ? res.note : n))
    const codes = res.note.items.filter((i) => itemIds.includes(i.id))
    toast({
      title: `${joinEs(codes.map((i) => codeOf(res.note, i)))}: ya no ${codes.length === 1 ? 'aparece como entregado' : 'aparecen como entregados'}`,
      description: res.alreadyNotified
        ? 'Al cliente ya le llegó el WhatsApp de entregado.'
        : undefined
    })
  }

  async function markUnrepairable(
    item: NoteItem,
    declined: boolean,
    reviewCost: string,
    sendWhatsApp: boolean
  ): Promise<void> {
    const price = money(reviewCost)
    const updated = await run(
      () =>
        api<ServiceNote>(`/service-notes/${current.id}/items/${item.id}`, {
          method: 'PUT',
          // Sin costo final: al devolverlo se cobra la revisión, no la reparación que no quedó
          body: JSON.stringify({
            status: 'unrepairable',
            declined,
            estimatedCost: price,
            finalCost: null,
            sendWhatsApp
          })
        }),
      'No se pudo cambiar el estado'
    )
    if (!updated) return
    setNote(updated)
    setDialog(null)
    toast({
      title: declined
        ? `${codeOf(updated, item)}: no quiso reparar`
        : `${codeOf(updated, item)} quedó sin arreglo`,
      description:
        [price && `Revisión: ${formatMoney(price)}.`, sendWhatsApp && 'Aviso en camino.']
          .filter(Boolean)
          .join(' ') || undefined
    })
  }

  async function deliver(input: DeliverInput): Promise<void> {
    const res = await run(
      () =>
        api<{ delivered: { itemId: string; code: string }[]; depositApplied?: number }>(
          `/service-notes/${current.id}/deliver`,
          {
            method: 'POST',
            body: JSON.stringify({
              itemIds: input.itemIds,
              warrantyDays:
                input.warrantyDays.trim() === '' ? undefined : Number(input.warrantyDays),
              finalCosts: Object.fromEntries(
                Object.entries(input.finalCosts).map(([id, v]) => [id, money(v)])
              ),
              sendWhatsApp: input.sendWhatsApp
            })
          }
        ),
      'No se pudo entregar'
    )
    if (!res) return
    setDialog(null)
    load()
    const notes = [
      res.depositApplied ? `Se descontó el anticipo de ${formatMoney(res.depositApplied)}.` : '',
      input.sendWhatsApp ? 'Aviso en camino por WhatsApp; el resultado aparece abajo.' : ''
    ].filter(Boolean)
    toast({
      title: `Entregado: ${res.delivered.map((d) => d.code).join(', ')}`,
      description: notes.join(' ') || undefined,
      action: {
        label: 'Deshacer',
        onClick: () => void undoDeliver(res.delivered.map((d) => d.itemId))
      }
    })
  }

  async function notify(): Promise<void> {
    const res = await run(
      () =>
        api<{ queued: boolean }>(`/service-notes/${current.id}/notify`, {
          method: 'POST',
          body: JSON.stringify({})
        }),
      'No se pudo avisar'
    )
    if (!res) return
    load()
    toast({
      title: 'Aviso en camino por WhatsApp',
      description: 'El resultado aparece abajo, en Mensajes.'
    })
  }

  async function resendReceived(): Promise<void> {
    const res = await run(
      () =>
        api<{ sent: boolean; status: string; error: string | null }>(
          `/service-notes/${current.id}/send-received`,
          { method: 'POST' }
        ),
      'No se pudo reenviar el aviso'
    )
    if (!res) return
    load()
    if (res.sent) toast({ title: 'Aviso de recibido enviado' })
    else if (res.status === 'pending')
      toast({ title: 'Aviso en camino', description: res.error ?? 'Se seguirá intentando solo.' })
    else
      toast({
        title: 'No se envió el aviso',
        description: res.error ?? undefined,
        variant: 'destructive'
      })
  }

  async function remind(): Promise<void> {
    const res = await run(
      () =>
        api<{ queued: boolean; note: ServiceNote }>(`/service-notes/${current.id}/remind`, {
          method: 'POST',
          body: JSON.stringify({})
        }),
      'No se pudo mandar el recordatorio'
    )
    if (!res) return
    setNote(res.note)
    toast({
      title: 'Recordatorio en camino por WhatsApp',
      description: 'El resultado aparece abajo, en Mensajes.'
    })
  }

  async function keep(item: NoteItem, input: KeepInput): Promise<void> {
    const res = await run(
      () =>
        api<{ productId: string | null; note: ServiceNote }>(
          `/service-notes/${current.id}/items/${item.id}/keep`,
          {
            method: 'POST',
            body: JSON.stringify({
              reason: input.reason ?? undefined,
              toProducts: input.toProducts
            })
          }
        ),
      'No se pudo guardar'
    )
    if (!res) return
    setNote(res.note)
    setDialog(null)
    toast({
      title: `${codeOf(res.note, item)} se quedó en el taller`,
      description: res.productId ? 'Está en Mis productos, en "A partes".' : undefined,
      action: res.productId
        ? {
            label: 'Ver en Mis productos',
            onClick: () => navigate('/products', { state: { tab: 'scrapped' } })
          }
        : undefined
    })
  }

  async function saveDeposit(amount: number | null): Promise<void> {
    const updated = await run(
      () =>
        api<ServiceNote>(`/service-notes/${current.id}/deposit`, {
          method: 'PUT',
          body: JSON.stringify({ deposit: amount })
        }),
      'No se guardó el anticipo'
    )
    if (!updated) return
    setNote(updated)
    setDialog(null)
    toast({ title: amount ? `Anticipo: ${formatMoney(amount)}` : 'Se quitó el anticipo' })
  }

  async function createWarranty(item: NoteItem, input: WarrantyInput): Promise<void> {
    const created = await run(
      () =>
        api<ServiceNote>(`/service-notes/${current.id}/warranty`, {
          method: 'POST',
          body: JSON.stringify({
            itemId: item.id,
            defect: input.defect.trim(),
            accessories: input.accessories || undefined,
            notes: input.notes.trim() || undefined,
            receivedById: input.receivedById ?? undefined,
            sendWhatsApp: input.sendWhatsApp
          })
        }),
      'No se pudo crear la garantía'
    )
    if (!created) return
    if (input.receivedById) setLastTechnicianId(input.receivedById)
    setDialog(null)
    toast({ title: `Nota de garantía ${created.ticketNumber} creada` })
    navigate(`/notes/${created.id}`, { state: { printLabels: true } })
  }

  async function deleteNote(): Promise<void> {
    const ok = await confirm({
      title: `¿Mandar la nota ${current.ticketNumber} a la Papelera?`,
      description: 'Se puede recuperar desde Configuración → Papelera.',
      confirmLabel: 'Mandar a la Papelera',
      destructive: true
    })
    if (!ok) return
    const res = await run(
      () => api(`/service-notes/${current.id}`, { method: 'DELETE' }),
      'No se pudo borrar la nota'
    )
    if (res === null) return
    toast({ title: `${current.ticketNumber} se mandó a la Papelera` })
    unsaved.current.clear()
    navigate('/notes', { state: GO_BACK })
  }

  /* ---------------- pantalla ---------------- */

  return (
    <div className={pageClass('detail')}>
      {confirmDialog}
      {leaveDialog}
      {/* Nota: ID, cliente y acciones de toda la nota */}
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-6 py-5">
        <div className="flex items-start gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-4">
              <h1 className="font-mono text-5xl font-extrabold tracking-tight text-foreground">
                {current.ticketNumber}
              </h1>
              <StatusBadge status={current.status} className="text-base" />
            </div>
            <p className="mt-2 text-2xl font-bold text-foreground">
              {current.client ? (
                <Link to={`/clients/${current.client.id}`} className="hover:underline">
                  {current.clientName ?? current.client.name}
                </Link>
              ) : (
                '—'
              )}
            </p>
            {current.clientName && current.client && (
              <p className="text-base text-muted-foreground">
                Está en la ficha de {current.client.name} (mismo teléfono)
              </p>
            )}
            <ContactPhone note={current} onSaved={setNote} />
            <p className="mt-1 text-base text-muted-foreground">
              Recibido el {formatDateTime(current.date)}
              {current.receivedBy ? ` por ${current.receivedBy.name}` : ''}
              {multi ? ` · ${current.items.length} aparatos` : ''}
            </p>
            {deposit > 0 && (
              <p className="mt-1 flex items-center gap-2 text-lg font-semibold text-foreground">
                <HandCoins className="size-5 text-muted-foreground" aria-hidden />
                Anticipo: {formatMoney(deposit)}
                <span className="text-base font-normal text-muted-foreground">
                  {current.depositUsedAt
                    ? current.depositReturned
                      ? `se le regresó el ${formatDate(current.depositUsedAt)}`
                      : `ya se descontó al entregar (${formatDate(current.depositUsedAt)})`
                    : !anyOpen
                      ? 'no se ha descontado ni regresado'
                      : current.depositAt
                        ? `dejó el ${formatDate(current.depositAt)}; se descuenta al entregar`
                        : 'se descuenta al entregar'}
                </span>
              </p>
            )}
            {current.originalNote && (
              <p className="mt-1 text-base">
                Garantía de{' '}
                <Link
                  to={`/notes/${current.originalNote.id}`}
                  className="font-semibold text-foreground underline underline-offset-4 hover:text-primary-hover"
                >
                  {current.originalNote.ticketNumber}
                </Link>
              </p>
            )}
            {current.warrantyNotes && current.warrantyNotes.length > 0 && (
              <p className="mt-1 text-base">
                Reingresos por garantía:{' '}
                {current.warrantyNotes.map((w, i) => (
                  <span key={w.id}>
                    {i > 0 && ', '}
                    <Link
                      to={`/notes/${w.id}`}
                      className="font-semibold text-foreground underline underline-offset-4 hover:text-primary-hover"
                    >
                      {w.ticketNumber}
                    </Link>{' '}
                    ({formatDate(w.createdAt)})
                  </span>
                ))}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-3">
            {waiting.length > 1 && (
              <Button
                size="lg"
                data-main-key={deliverAll || undefined}
                className="h-14 px-6 text-lg"
                disabled={busy}
                onClick={() => setDialog({ kind: 'deliver', preselect: waiting.map((w) => w.id) })}
              >
                <PackageCheck className="size-6" aria-hidden />
                {allWaiting
                  ? `Entregar todo (${open.length})`
                  : `Entregar los ${waiting.length} listos`}
              </Button>
            )}
            {hasPhone && toNotify.length > 0 && (
              <Button variant="outline" size="lg" disabled={busy} onClick={() => void notify()}>
                <BellRing aria-hidden /> {notifyLabel(current, toNotify)}
              </Button>
            )}
            {canRemind && remindDue && (
              <Button variant="outline" size="lg" disabled={busy} onClick={() => void remind()}>
                <BellRing aria-hidden /> Mandar recordatorio
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="lg" disabled={busy}>
                  <MoreHorizontal aria-hidden /> Más
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-72">
                <DropdownMenuItem
                  className={MENU_ITEM}
                  onSelect={() => setDialog({ kind: 'labels', itemIds: null })}
                >
                  <Printer aria-hidden />
                  {multi ? 'Imprimir las etiquetas de todos' : 'Imprimir etiqueta'}
                </DropdownMenuItem>
                {hasPhone && anyOpen && (
                  <DropdownMenuItem className={MENU_ITEM} onSelect={() => void resendReceived()}>
                    <MessageCircle aria-hidden /> Reenviar aviso de recibido
                  </DropdownMenuItem>
                )}
                {hasPhone && (
                  <DropdownMenuItem
                    className={MENU_ITEM}
                    onSelect={() => setDialog({ kind: 'manual-message' })}
                  >
                    <Send aria-hidden /> Mandar WhatsApp a mano…
                  </DropdownMenuItem>
                )}
                {canRemind && !remindDue && (
                  <DropdownMenuItem className={MENU_ITEM} onSelect={() => void remind()}>
                    <BellRing aria-hidden /> Mandar recordatorio para que pase
                  </DropdownMenuItem>
                )}
                {canReturnDeposit && (
                  <DropdownMenuItem
                    className={MENU_ITEM}
                    onSelect={() => void markDepositReturned()}
                  >
                    <HandCoins aria-hidden /> Ya se le regresó el anticipo…
                  </DropdownMenuItem>
                )}
                {anyOpen && (!current.depositUsedAt || current.depositReturned) && (
                  <DropdownMenuItem
                    className={MENU_ITEM}
                    onSelect={() => setDialog({ kind: 'deposit' })}
                  >
                    <HandCoins aria-hidden />
                    {deposit > 0 && !current.depositReturned
                      ? 'Cambiar el anticipo'
                      : 'Dejó anticipo…'}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className={MENU_ITEM}
                  variant="destructive"
                  onSelect={() => void deleteNote()}
                >
                  <Trash2 aria-hidden /> Mandar la nota a la Papelera
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </section>

      {/* Un aparato por tarjeta */}
      {current.items.map((item) => (
        <ItemCard
          key={item.id}
          item={item}
          code={codeOf(current, item)}
          receivedAt={current.date}
          multi={multi}
          technicians={technicians}
          busy={busy}
          mainKey={item === mainItem}
          notice={<ItemNotice item={item} message={noticeOf(current, item)} onChanged={load} />}
          onAction={(a) => void itemAction(item, a)}
          onSave={(patch) => saveItem(item, patch)}
          onEditingChange={(on) =>
            setEditing((ids) => (on ? [...ids, item.id] : ids.filter((i) => i !== item.id)))
          }
          onUnsaved={onUnsaved}
        />
      ))}

      <MessagesHistory
        noteId={current.id}
        messages={current.whatsappMessages ?? []}
        onChanged={load}
      />

      {/* Diálogos */}
      {dialog?.kind === 'ready' && (
        <ReadyDialog
          note={current}
          item={dialog.item}
          technicians={technicians}
          defaultTechnician={getLastRepairerId()}
          onCancel={() => setDialog(null)}
          onConfirm={(input) => markReady(dialog.item, input)}
        />
      )}
      {dialog?.kind === 'unrepairable' && (
        <UnrepairableDialog
          note={current}
          item={dialog.item}
          declined={dialog.declined}
          onCancel={() => setDialog(null)}
          onConfirm={(cost, send) => markUnrepairable(dialog.item, dialog.declined, cost, send)}
        />
      )}
      {dialog?.kind === 'cancel' && (
        <CancelItemDialog
          note={current}
          item={dialog.item}
          onCancel={() => setDialog(null)}
          onConfirm={(returned) => cancelItem(dialog.item, returned)}
        />
      )}
      {dialog?.kind === 'deliver' && (
        <DeliverDialog
          note={current}
          preselect={dialog.preselect}
          warrantyDays={warrantyDays}
          onCancel={() => setDialog(null)}
          onConfirm={deliver}
        />
      )}
      {dialog?.kind === 'warranty' && (
        <WarrantyDialog
          note={current}
          item={dialog.item}
          onCancel={() => setDialog(null)}
          technicians={technicians}
          defaultTechnician={getLastTechnicianId()}
          onConfirm={(input) => createWarranty(dialog.item, input)}
        />
      )}
      {dialog?.kind === 'keep' && (
        <KeepDialog
          note={current}
          item={dialog.item}
          onCancel={() => setDialog(null)}
          onConfirm={(input) => keep(dialog.item, input)}
        />
      )}
      {dialog?.kind === 'deposit' && (
        <DepositDialog note={current} onCancel={() => setDialog(null)} onConfirm={saveDeposit} />
      )}
      {dialog?.kind === 'manual-message' && (
        <ManualMessageDialog
          noteId={current.id}
          onClose={() => setDialog(null)}
          onSent={(n) => {
            setNote(n)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'labels' && (
        <LabelsDialog note={current} itemIds={dialog.itemIds} onClose={() => setDialog(null)} />
      )}
      {askLabels && !dialog && current.id === id && (
        <LabelsDialog
          note={current}
          itemIds={null}
          onClose={() => navigate(`/notes/${id}`, { replace: true, state: null })}
        />
      )}
    </div>
  )
}
