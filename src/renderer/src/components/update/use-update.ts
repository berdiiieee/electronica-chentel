import { useEffect, useState } from 'react'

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
