import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useServerEvent } from '@/lib/system'

/** Si WhatsApp está conectado ahora (null: todavía no se sabe) */
export function useWhatsAppConnected(): boolean | null {
  const [connected, setConnected] = useState<boolean | null>(null)
  useEffect(() => {
    api<{ status: string }>('/whatsapp/status', { quiet: true })
      .then((s) => setConnected(s.status === 'connected'))
      .catch(() => undefined)
  }, [])
  useServerEvent((e) => {
    if (e.type === 'whatsapp') setConnected(e.status === 'connected')
  })
  return connected
}
