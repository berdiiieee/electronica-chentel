import { NOTE_STATUS_INFO } from '@/lib/status'

export interface Client {
  id: string
  name: string
  phone: string | null
  /** 'mx' | 'us' (número de Estados Unidos, +1) */
  phoneCountry: 'mx' | 'us'
  email: string | null
  address: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
  serviceNotes?: ServiceNote[]
}

/** Cliente como lo devuelve la búsqueda con ?withLastNote=true */
export interface ClientSearchResult extends Omit<Client, 'serviceNotes'> {
  serviceNotes: {
    id: string
    ticketNumber: string
    deviceType: string | null
    brand: string
    model: string | null
    date: string
  }[]
}

export interface Technician {
  id: string
  name: string
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface DeviceSuggestions {
  deviceType: string | null
  brands: string[]
  defects: string[]
}

export interface ServiceNoteSummary {
  id: string
  ticketNumber: string
  defect: string
  status: string
  createdAt: string
  client: { id: string; name: string }
}

export interface ServiceNote {
  id: string
  ticketNumber: string
  date: string
  deviceType: string | null
  brand: string
  model: string | null
  serialNumber: string | null
  defect: string
  notes: string | null
  estimatedCost: number | null
  finalCost: number | null
  workDone: string | null
  status: string
  rework: boolean
  deliveredAt: string | null
  notifiedAt: string | null
  createdAt: string
  updatedAt: string
  clientId: string
  originalNoteId: string | null
  receivedById: string | null
  repairedById: string | null
  receivedBy?: { id: string; name: string } | null
  repairedBy?: { id: string; name: string } | null
  client?: { id: string; name: string; phone: string | null; phoneCountry?: 'mx' | 'us' }
  originalNote?: ServiceNoteSummary | null
  warrantyNotes?: ServiceNoteSummary[]
  warranty: Warranty | null
  whatsappMessages?: WhatsAppMessage[]
}

export interface Warranty {
  id: string
  startDate: string
  endDate: string
  isActive: boolean
  serviceNoteId: string
}

export interface WhatsAppMessage {
  id: string
  to: string
  message: string
  /** pending (en cola o reintentando) | sent | failed (se dejó de intentar) */
  status: 'pending' | 'sent' | 'failed'
  attempts: number
  errorMessage: string | null
  sentAt: string | null
  createdAt: string
  serviceNoteId: string
}

/** Configuración compartida por todas las PCs */
export interface AppSettings {
  businessName: string
  businessHours: string
  warrantyDays: number
  templateReceived: string
  templateReady: string
  templateDelivered: string
}

export interface TrashContents {
  /** Cuántos llevan más de purgeAfterDays días (se pueden borrar para siempre) */
  purgeable: number
  purgeAfterDays: number
  notes: {
    id: string
    ticketNumber: string
    deviceType: string | null
    brand: string
    model: string | null
    defect: string
    deletedAt: string
    deletedBy: string | null
    client: { name: string }
  }[]
  clients: {
    id: string
    name: string
    phone: string
    deletedAt: string
    deletedBy: string | null
  }[]
  products: { id: string; description: string; deletedAt: string; deletedBy: string | null }[]
  parts: {
    id: string
    name: string
    quantity: number
    deletedAt: string
    deletedBy: string | null
  }[]
}

export interface DeviceTypeResponse {
  id: string
  name: string
  synonyms: { id: string; name: string }[]
  brands: { id: string; name: string }[]
  defects: { id: string; name: string }[]
}

export interface Product {
  id: string
  description: string
  detailsOnPurchase: string | null
  workDone: string | null
  purchasePrice: number
  expectedPrice: number | null
  minPrice: number | null
  salePrice: number | null
  quantity: number
  originalQuantity: number
  partsQuantity: number
  partsCost: number
  notes: string | null
  status: string
  soldAt: string | null
  createdAt: string
  updatedAt: string
  parts?: Part[]
  sales?: ProductSale[]
}

export interface ProductSale {
  id: string
  quantity: number
  unitPrice: number
  soldAt: string
  createdAt: string
  productId: string
}

export interface Part {
  id: string
  name: string
  quantity: number
  origin: string
  sourceProductId: string | null
  purchasePrice: number | null
  reason: string | null
  takenNote: string | null
  status: string
  createdAt: string
  updatedAt: string
  sourceProduct?: { id: string; description: string } | null
}

export const PART_ORIGINS = [
  { value: 'purchased', label: 'Comprada' },
  { value: 'from_product', label: 'Para partes' }
] as const

export const PART_STATUSES = [
  { value: 'available', label: 'Disponible' },
  { value: 'out_of_stock', label: 'Agotado' }
] as const

export const PRODUCT_STATUSES = [
  { value: 'in_progress', label: 'En proceso' },
  { value: 'for_sale', label: 'Listo para vender' },
  { value: 'sold', label: 'Vendido' },
  { value: 'scrapped', label: 'Para partes' }
] as const

export const NOTE_STATUSES = (
  ['pending', 'completed', 'delivered', 'unrepairable', 'cancelled'] as const
).map((value) => ({ value, label: NOTE_STATUS_INFO[value].label }))
