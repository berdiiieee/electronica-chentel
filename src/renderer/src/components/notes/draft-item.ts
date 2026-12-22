import { useCallback } from 'react'
import { normalizeText } from '@/lib/format'
import type { DeviceTypeResponse } from '@/types'

export interface DraftItem {
  key: string
  deviceType: string
  brand: string
  defect: string
  model: string
  serialNumber: string
  estimatedCost: string
  notes: string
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
