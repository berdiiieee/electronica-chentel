import { useEffect, useState } from 'react'
import { toast } from '@/hooks/use-toast'

export type UpdateInfo = Awaited<ReturnType<typeof window.chentel.getUpdateInfo>>
export type UpdateState = UpdateInfo['state']

/** Versión instalada y estado de la actualización automática (llega en vivo desde main). */
export function useUpdateInfo(): UpdateInfo | null {
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  useEffect(() => {
    let cancelled = false
    void window.chentel.getUpdateInfo().then((i) => {
      if (!cancelled) setInfo(i)
    })
    const off = window.chentel.onUpdateInfo(setInfo)
    return () => {
      cancelled = true
      off()
    }
  }, [])
  return info
}

/** Cuánto se espera la respuesta de GitHub antes de dejar de esperar el resultado */
const CHECK_TIMEOUT_MS = 90_000

/**
 * Busca una versión nueva y dice el resultado en un aviso: "ya tienes la más nueva",
 * "hay una nueva y se está bajando" o por qué no se pudo. Para los botones de buscar:
 * sin esto, el botón no daba ninguna respuesta si no había nada nuevo.
 */
export async function checkForUpdateWithFeedback(): Promise<void> {
  const report = (info: UpdateInfo): boolean => {
    const s = info.state
    switch (s.status) {
      case 'checking':
        return false
      case 'idle':
        toast({
          title: 'Ya tienes la versión más nueva',
          description: `Esta PC tiene la versión ${info.current}.`
        })
        return true
      case 'downloading':
        toast({
          title: `Hay una versión nueva: ${s.version}`,
          description: 'Se está bajando. Cuando termine, arriba sale el botón para instalarla.'
        })
        return true
      case 'ready':
        toast({
          title: `La versión ${s.version} ya está lista`,
          description: 'Instálala con el botón “Reiniciar y actualizar”.'
        })
        return true
      case 'installing':
        return true
      case 'off':
        toast({ title: 'No se buscan versiones nuevas', description: s.reason })
        return true
      case 'error':
        toast({
          title: 'No se pudo buscar la versión nueva',
          description: s.message,
          variant: 'destructive'
        })
        return true
    }
  }

  let off: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const done = (): void => {
    off?.()
    if (timer) clearTimeout(timer)
  }
  // Escuchar antes de pedir, para no perder la respuesta si llega muy rápido
  off = window.chentel.onUpdateInfo((info) => {
    if (report(info)) done()
  })
  timer = setTimeout(() => {
    off?.()
    toast({
      title: 'GitHub está tardando en responder',
      description: 'Se sigue buscando; el resultado sale en el encabezado.'
    })
  }, CHECK_TIMEOUT_MS)
  const first = await window.chentel.checkForUpdate()
  if (
    first.state.status !== 'checking' &&
    first.state.status !== 'idle' &&
    first.state.status !== 'error'
  ) {
    // Ya estaba bajando, lista o apagada: no hay búsqueda nueva, se dice cómo va
    report(first)
    done()
  }
}
