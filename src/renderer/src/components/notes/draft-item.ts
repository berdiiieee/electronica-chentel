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

/** Id del campo en la pantalla (DeviceCard) */
export const itemFieldId = (
  item: Pick<DraftItem, 'key'>,
  field: 'device' | 'brand' | 'defect' | 'accessories'
): string => `item-${item.key}-${field}`

/** El primer campo que le falta, o null si ya está completo */
export function firstMissingField(item: DraftItem): 'device' | 'brand' | 'defect' | null {
  if (!item.deviceType.trim()) return 'device'
  if (!item.brand.trim()) return 'brand'
  return item.defect.trim() ? null : 'defect'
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
