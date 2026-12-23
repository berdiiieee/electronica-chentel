import { BadgeDollarSign, Hash, Laptop, Type, Wifi, type LucideIcon } from 'lucide-react'
import type { LabelKind } from '@/lib/labels'

export const LABEL_ICONS: Record<LabelKind, LucideIcon> = {
  price: BadgeDollarSign,
  laptop: Laptop,
  hotspot: Wifi,
  id: Hash,
  text: Type
}
