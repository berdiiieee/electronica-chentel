import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { formatMoney, joinEs } from '@/lib/format'
import { codeOf, isItemWaitingPickup } from '@/lib/notes'
import type { AppSettings, ServiceNote } from '@/types'
import { DeliverDialog, type DeliverInput } from './NoteDialogs'

const money = (v: string): number | null => (v.trim() === '' ? null : Number(v))

const failed = (title: string, err: unknown): void => {
  toast({
    title,
    description: err instanceof Error ? err.message : undefined,
    variant: 'destructive'
  })
}

/**
 * Entregar al cliente: la misma ventana desde la nota y desde cada renglón de Notas, con su
 * "Deshacer" en el aviso.
 */
export function useDeliver(
  /** La nota cambió. Con "Deshacer" llega ya corregida */
  onChanged: (note?: ServiceNote) => void
): {
  /** Va en la pantalla que lo usa */
  deliverDialog: ReactNode
  openDeliver: (note: ServiceNote, preselect: string[]) => void
  /** Desde la lista: pide la nota completa y marca lo que está listo */
  openDeliverById: (noteId: string) => Promise<void>
  undoDeliver: (noteId: string, itemIds: string[]) => Promise<void>
} {
  const [open, setOpen] = useState<{ note: ServiceNote; preselect: string[] } | null>(null)
  const [warrantyDays, setWarrantyDays] = useState(30)
  // El aviso con "Deshacer" dura más que esta pantalla: siempre avisa a la de ahora
  const changed = useRef(onChanged)
  useEffect(() => {
    changed.current = onChanged
  })
  useEffect(() => {
    api<AppSettings>('/settings')
      .then((s) => setWarrantyDays(s.warrantyDays))
      .catch(() => undefined)
  }, [])

  async function openDeliverById(noteId: string): Promise<void> {
    try {
      const note = await api<ServiceNote>(`/service-notes/${noteId}`)
      const waiting = note.items.filter(isItemWaitingPickup)
      if (waiting.length > 0) setOpen({ note, preselect: waiting.map((i) => i.id) })
      else {
        // La acaban de entregar en la otra PC
        toast({ title: `${note.ticketNumber} ya no está lista para entregar`, variant: 'info' })
        changed.current()
      }
    } catch (err) {
      failed('No se pudo abrir la nota', err)
    }
  }

  async function undoDeliver(noteId: string, itemIds: string[]): Promise<void> {
    try {
      const res = await api<{ note: ServiceNote; alreadyNotified: boolean }>(
        `/service-notes/${noteId}/undo-deliver`,
        { method: 'POST', body: JSON.stringify({ itemIds }) }
      )
      changed.current(res.note)
      const codes = res.note.items.filter((i) => itemIds.includes(i.id))
      toast({
        title: `${joinEs(codes.map((i) => codeOf(res.note, i)))}: ya no ${codes.length === 1 ? 'aparece como entregado' : 'aparecen como entregados'}`,
        description: res.alreadyNotified
          ? 'Al cliente ya le llegó el WhatsApp de entregado.'
          : undefined
      })
    } catch (err) {
      failed('No se pudo corregir la entrega', err)
    }
  }

  async function deliver(note: ServiceNote, input: DeliverInput): Promise<void> {
    try {
      const res = await api<{
        delivered: { itemId: string; code: string }[]
        depositApplied?: number
      }>(`/service-notes/${note.id}/deliver`, {
        method: 'POST',
        body: JSON.stringify({
          itemIds: input.itemIds,
          warrantyDays: input.warrantyDays.trim() === '' ? undefined : Number(input.warrantyDays),
          finalCosts: Object.fromEntries(
            Object.entries(input.finalCosts).map(([id, v]) => [id, money(v)])
          ),
          sendWhatsApp: input.sendWhatsApp
        })
      })
      setOpen(null)
      changed.current()
      const notes = [
        res.depositApplied ? `Se descontó el anticipo de ${formatMoney(res.depositApplied)}.` : '',
        input.sendWhatsApp ? 'Aviso en camino por WhatsApp.' : ''
      ].filter(Boolean)
      toast({
        title: `Entregado: ${res.delivered.map((d) => d.code).join(', ')}`,
        description: notes.join(' ') || undefined,
        action: {
          label: 'Deshacer',
          onClick: () =>
            void undoDeliver(
              note.id,
              res.delivered.map((d) => d.itemId)
            )
        }
      })
    } catch (err) {
      failed('No se pudo entregar', err)
    }
  }

  return {
    deliverDialog: open && (
      <DeliverDialog
        note={open.note}
        preselect={open.preselect}
        warrantyDays={warrantyDays}
        onCancel={() => setOpen(null)}
        onConfirm={(input) => deliver(open.note, input)}
      />
    ),
    openDeliver: (note, preselect) => setOpen({ note, preselect }),
    openDeliverById,
    undoDeliver
  }
}
