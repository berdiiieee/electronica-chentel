import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { normalizeText } from '@/lib/format'
import { listEdit, type ListEdit } from '@/lib/hidden-suggestions'
import type { DeviceSuggestions, DeviceTypeResponse } from '@/types'

export interface DraftItem {
  key: string
  deviceType: string
  brand: string
  defect: string
  model: string
  serialNumber: string
  estimatedCost: string
  notes: string
  /** Lo que dejó con el aparato, separado por comas ("Cargador, Control") */
  accessories: string
  moreOpen: boolean
  /** Con varios aparatos, los que ya están completos se pueden ver en una sola línea */
  collapsed: boolean
}

let keySeq = 0
export function emptyItem(): DraftItem {
  keySeq += 1
  return {
    key: `item-${keySeq}`,
    deviceType: '',
    brand: '',
    defect: '',
    model: '',
    serialNumber: '',
    estimatedCost: '',
    notes: '',
    accessories: '',
    moreOpen: false,
    collapsed: false
  }
}

export function itemMissing(item: DraftItem): string[] {
  const out: string[] = []
  if (!item.deviceType.trim()) out.push('aparato')
  if (!item.brand.trim()) out.push('marca')
  if (!item.defect.trim()) out.push('falla')
  return out
}

export function itemHasData(item: DraftItem): boolean {
  return [
    item.deviceType,
    item.brand,
    item.defect,
    item.model,
    item.serialNumber,
    item.notes,
    item.accessories,
    item.estimatedCost
  ].some((v) => v.trim())
}

/** Nombre oficial si lo escrito coincide con un aparato o con uno de sus sinónimos. */
export function useDeviceResolver(
  deviceTypes: DeviceTypeResponse[]
): (text: string) => string | null {
  return useCallback(
    (text: string): string | null => {
      const q = normalizeText(text)
      if (!q) return null
      const found = deviceTypes.find(
        (d) => normalizeText(d.name) === q || d.synonyms.some((s) => normalizeText(s.name) === q)
      )
      return found?.name ?? null
    },
    [deviceTypes]
  )
}

/** Lo que suelen dejar con ese aparato, para el campo "¿Dejó algo más?" al editar. */
export function useAccessorySuggestions(deviceType: string): {
  suggestions: string[]
  edit: ListEdit
} {
  const key = deviceType.trim()
  const [found, setFound] = useState<{ key: string; data: DeviceSuggestions } | null>(null)
  const load = useCallback((): void => {
    if (!key) return
    api<DeviceSuggestions>(`/device-types/${encodeURIComponent(key)}/suggestions`)
      .then((data) => setFound({ key, data }))
      .catch(() => undefined)
  }, [key])
  useEffect(() => {
    const timer = setTimeout(load, 200)
    return () => clearTimeout(timer)
  }, [load])
  const data = key && found?.key === key ? found.data : null
  return {
    suggestions: data?.accessories ?? [],
    edit: listEdit({ list: 'accessory', device: key }, data?.hidden?.accessories, load)
  }
}
