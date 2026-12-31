import { toast, type ToastAction } from '@/hooks/use-toast'
import { api } from './api'

/**
 * El botón "Deshacer" de los avisos. Las pantallas se actualizan solas con el cambio, así que
 * sirve aunque ya se haya pasado a otra.
 */

function button(run: () => Promise<void>): ToastAction {
  return {
    label: 'Deshacer',
    onClick: () =>
      void run().catch((err) =>
        toast({
          title: 'No se pudo deshacer',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      )
  }
}

/** Lo que se acaba de marcar en una nota. `undone`: qué decir al terminar */
export const undoMark = (undoId: string | undefined, undone: string): ToastAction | undefined =>
  undoId === undefined
    ? undefined
    : button(async () => {
        const res = await api<{ alreadyNotified: boolean }>(`/service-notes/undo/${undoId}`, {
          method: 'POST'
        })
        toast({
          title: undone,
          description: res.alreadyNotified
            ? 'Al cliente ya le había llegado el WhatsApp.'
            : undefined
        })
      })

/** Lo que se acaba de mandar a la Papelera */
export const undoTrash = (
  type: 'note' | 'client' | 'product' | 'part' | 'item',
  id: string,
  name: string
): ToastAction =>
  button(async () => {
    await api(`/trash/${type}/${id}/restore`, { method: 'POST' })
    toast({ title: `${name}: ya no está en la Papelera` })
  })
