import type { NoteItem, ServiceNote, WhatsAppMessage } from '@/types'

/** "Aviso de listo", "Aviso de recibido"… */
export const NOTICE_NAME: Record<string, string> = {
  received: 'de recibido',
  ready: 'de listo',
  unrepaired: 'de sin arreglo',
  declined: 'de sin reparar',
  reminder: 'para recordarle',
  delivered: 'de entregado'
}

/** Número al que se avisa en esta nota, o null si no tiene */
export const contactPhone = (note: Pick<ServiceNote, 'contactPhone' | 'client'>): string | null =>
  note.contactPhone || note.client?.phone || null

/** El último aviso de un aparato. Los de antes de la 1.0.9 no se sabe cuál fue. */
export const noticeOf = (note: ServiceNote, item: NoteItem): WhatsAppMessage | null =>
  note.whatsappMessages?.find((m) => m.id === item.noticeMessageId) ?? null
