import { toast } from '@/hooks/use-toast'
import { withActivity } from './activity'

/**
 * Manda las etiquetas de una nota a la DYMO y avisa cómo le fue. `count`: cuántos aparatos son.
 * Devuelve true si salieron.
 */
export async function printNoteLabels(
  noteId: string,
  itemIds: string[] | null,
  count: number,
  copies: number
): Promise<boolean> {
  const res = await withActivity('Imprimiendo…', () =>
    window.chentel.printDeviceLabels(noteId, itemIds, copies)
  )
  const total = count * copies
  if (res.ok)
    toast({
      title:
        total === 1
          ? 'Etiqueta enviada a la impresora'
          : `${total} etiquetas enviadas a la impresora`
    })
  else if (!res.cancelled)
    toast({
      title: 'No se imprimió la etiqueta',
      description: res.error ?? 'Revisa que la impresora esté prendida y conectada.',
      variant: 'destructive'
    })
  return res.ok
}
