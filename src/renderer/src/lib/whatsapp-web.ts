import { toast } from '@/hooks/use-toast'

export interface WhatsAppText {
  to: string
  phoneCountry: 'mx' | 'us'
  message: string
}

/** Abre WhatsApp Web. Devuelve si se abrió y si el mensaje hay que pegarlo. */
export async function openWhatsAppWeb(t: WhatsAppText): Promise<{ ok: boolean; copied?: boolean }> {
  const res = await window.chentel.openWhatsApp(t.to, t.phoneCountry, t.message)
  if (!res.ok)
    toast({
      title: 'No se pudo abrir WhatsApp Web',
      description: res.error,
      variant: 'destructive'
    })
  return res
}
