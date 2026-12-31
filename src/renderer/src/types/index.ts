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
  /** Otros nombres con los que aparecía (programa anterior), uno por línea */
  otherNames?: string | null
  /** Otros números (el principal es `phone`) */
  phones?: ClientPhone[]
  createdAt: string
  updatedAt: string
  serviceNotes?: ServiceNote[]
}

export interface ClientPhone {
  id: string
  phone: string
  phoneCountry: 'mx' | 'us'
}

/** Cliente como lo devuelve la búsqueda con ?withLastNote=true */
export interface ClientSearchResult extends Omit<Client, 'serviceNotes'> {
  serviceNotes: {
    id: string
    ticketNumber: string
    date: string
    /** Número al que se avisó en esa nota (se propone para la siguiente) */
    contactPhone?: string | null
    contactCountry?: 'mx' | 'us' | null
    items: { letter: string; deviceType: string | null; brand: string; model: string | null }[]
  }[]
}

/** GET /clients/search: los que mejor coinciden y cuántos hay en total */
export interface ClientSearchPage {
  total: number
  clients: ClientSearchResult[]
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
  /** Lo que suelen dejar con ese aparato (control, base…) */
  accessories: string[]
  /** Lo que se quitó de cada lista con clic derecho */
  hidden?: { brands: string[]; defects: string[]; accessories: string[] }
}

export interface ServiceNoteSummary {
  id: string
  ticketNumber: string
  status: string
  createdAt: string
}

/** Un aparato de la nota (ID-1012-A). Con un solo aparato la letra no se muestra. */
export interface NoteItem {
  id: string
  noteId: string
  letter: string
  position: number
  deviceType: string | null
  brand: string
  model: string | null
  serialNumber: string | null
  defect: string
  notes: string | null
  estimatedCost: number | null
  finalCost: number | null
  /** pending | completed | delivered | unrepairable | cancelled | abandoned */
  status: string
  rework: boolean
  workDone: string | null
  /** Sin arreglo porque el cliente no quiso la reparación */
  declined?: boolean
  notifiedAt: string | null
  /** Su último aviso (está en whatsappMessages) */
  noticeMessageId?: string | null
  /** Cuándo se le regresó al cliente (también los que no tienen arreglo) */
  deliveredAt: string | null
  /** Cuándo quedó listo (o "No tiene arreglo") */
  readyAt?: string | null
  /** Piezas de Partes que se usaron en este aparato ("Usé…") */
  partUses?: PartUseInItem[]
  /** Lo que dejó junto con el aparato: "Cargador, Control" */
  accessories?: string | null
  /** Último recordatorio que se le mandó para que pase por él */
  remindedAt?: string | null
  reminderCount?: number
  /** Cuándo se marcó "Se quedó en el taller" */
  abandonedAt?: string | null
  repairedById: string | null
  originalItemId: string | null
  createdAt: string
  updatedAt: string
  repairedBy?: { id: string; name: string } | null
  warranty: Warranty | null
  /** Solo si ha regresado por garantía: la que vale es la de su última entrega */
  warrantyNow?: WarrantyNow | null
  originalItem?: {
    id: string
    letter: string
    note: { id: string; ticketNumber: string; lettered: boolean }
  } | null
  warrantyItems?: {
    id: string
    letter: string
    status: string
    defect: string
    note: { id: string; ticketNumber: string; createdAt: string }
  }[]
}

export interface ServiceNote {
  id: string
  ticketNumber: string
  /** Se hizo con varios aparatos: cada uno lleva su letra */
  lettered: boolean
  date: string
  /** Resumen de sus aparatos: pending | completed | delivered | cancelled */
  status: string
  deliveredAt: string | null
  createdAt: string
  updatedAt: string
  clientId: string
  /** Número al que se avisa por WhatsApp (vacío = el principal del cliente) */
  contactPhone?: string | null
  contactCountry?: 'mx' | 'us' | null
  /** De quién es la nota, si no es del cliente en cuya ficha está (dio el teléfono de ella) */
  clientName?: string | null
  /** Anticipo que dejó (opcional) y cuándo; depositUsedAt = ya se descontó al entregar */
  deposit?: number | null
  depositAt?: string | null
  depositUsedAt?: string | null
  /** No se descontó: se le regresó al cliente al cancelar */
  depositReturned?: boolean
  originalNoteId: string | null
  receivedById: string | null
  receivedBy?: { id: string; name: string } | null
  client?: {
    id: string
    name: string
    phone: string | null
    phoneCountry?: 'mx' | 'us'
    email?: string | null
    address?: string | null
    notes?: string | null
    phones?: ClientPhone[]
  }
  items: NoteItem[]
  originalNote?: ServiceNoteSummary | null
  warrantyNotes?: ServiceNoteSummary[]
  whatsappMessages?: WhatsAppMessage[]
  /** Recién marcada (listo, sin arreglo o no quiso): para el botón "Deshacer" */
  undoId?: string
}

export interface NotePage {
  notes: ServiceNote[]
  nextCursor: string | null
}

export interface WarrantyNow {
  itemId: string
  noteId: string
  /** Nota de la última entrega */
  code: string
  endDate: string
  isActive: boolean
  /** Está otra vez en el taller por garantía */
  inShop: { itemId: string; noteId: string; code: string } | null
}

export interface Warranty {
  id: string
  startDate: string
  endDate: string
  isActive: boolean
  noteItemId: string
}

export interface WhatsAppMessage {
  id: string
  to: string
  message: string
  /** pending (en cola o reintentando) | sent | failed (se dejó de intentar) */
  status: 'pending' | 'sent' | 'failed'
  attempts: number
  errorMessage: string | null
  /** received | ready | unrepaired | declined | reminder | delivered | other (vacío: de antes) */
  kind?: string | null
  /** Lo mandó una persona desde WhatsApp Web */
  manual?: boolean
  /** "Ya le avisé" por otro lado */
  dismissedAt?: string | null
  /** No tiene WhatsApp en su país, pero ese número sí existe en este */
  otherCountry?: 'mx' | 'us' | null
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
  templateUnrepaired: string
  templateDeclined: string
  templateDelivered: string
  templateReminder: string
  /** Días sin recoger para que aparezca en "Recordar" */
  reminderDays: number
}

export interface TrashContents {
  /** Cuántos llevan más de purgeAfterDays días (se pueden borrar para siempre) */
  purgeable: number
  purgeAfterDays: number
  notes: {
    id: string
    ticketNumber: string
    items: {
      letter: string
      deviceType: string | null
      brand: string
      model: string | null
      defect: string
    }[]
    deletedAt: string
    deletedBy: string | null
    clientName: string | null
    client: { name: string }
  }[]
  clients: {
    id: string
    name: string
    phone: string
    deletedAt: string
    deletedBy: string | null
  }[]
  /** Aparatos que se quitaron de una nota */
  items: {
    id: string
    code: string
    clientName: string
    item: { deviceType: string | null; brand: string; model: string | null }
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
  /** Se quitó de la lista: ya no se sugiere, pero al escribirlo se reconoce */
  hidden?: boolean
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
  /** Datos para la etiqueta de laptop / PC (opcionales) */
  shortName: string | null
  cpu: string | null
  ram: string | null
  storage: string | null
  os: string | null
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
  sourceProduct?: { id: string; description: string; deletedAt?: string | null } | null
  /** Los últimos "Usé…" de esta compra */
  uses?: PartUse[]
}

/** Un "Usé…": cuántas piezas y, si se dijo, en qué equipo */
export interface PartUse {
  id: string
  quantity: number
  createdAt: string
  noteItem: {
    letter: string
    note: { id: string; ticketNumber: string; lettered: boolean }
  } | null
}

export interface PartUseInItem {
  id: string
  partName: string
  quantity: number
  unitCost: number | null
  createdAt: string
}

/** Respuesta de POST /parts/consume */
export interface ConsumeResult {
  useIds: string[]
  parts: Part[]
  noteCode: string | null
}

export const NOTE_STATUSES = (
  ['pending', 'completed', 'delivered', 'unrepairable', 'cancelled', 'abandoned'] as const
).map((value) => ({ value, label: NOTE_STATUS_INFO[value].label }))

/** Respuesta de GET /service-notes/reminders */
export interface ReminderList {
  days: number
  notes: ReminderNote[]
}

export interface ReminderNote {
  id: string
  ticketNumber: string
  clientName: string
  phone: string | null
  devices: { id: string; code: string; label: string; status: string; declined: boolean }[]
  readySince: string | null
  lastReminder: string | null
  reminders: number
}

/** GET /service-notes/failed-notices: un aviso que no le llegó al cliente */
export interface FailedNotice {
  id: string
  noteId: string
  ticketNumber: string
  clientName: string
  phone: string | null
  kind: string | null
  error: string | null
  otherCountry: 'mx' | 'us' | null
  createdAt: string
  /** "ID-1012-A Laptop HP" */
  devices: string[]
}
