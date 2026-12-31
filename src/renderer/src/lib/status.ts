import {
  Archive,
  Ban,
  CircleCheckBig,
  CircleX,
  Clock,
  HandCoins,
  PackageCheck,
  Wrench,
  type LucideIcon
} from 'lucide-react'

export type NoteStatus =
  | 'pending'
  | 'completed'
  | 'delivered'
  | 'cancelled'
  | 'unrepairable'
  | 'declined'
  | 'abandoned'

interface StatusInfo {
  label: string
  /** Clases de color para la etiqueta (fondo + texto + borde) */
  className: string
  icon: LucideIcon
}

/**
 * Cada estado tiene color, ícono y palabra: nunca se depende solo del color
 * (hay personas que no distinguen bien rojo/verde).
 */
export const NOTE_STATUS_INFO: Record<NoteStatus, StatusInfo> = {
  pending: {
    label: 'En taller',
    className: 'bg-amber-50 text-amber-800 border-amber-300',
    icon: Wrench
  },
  completed: {
    label: 'Listo para entregar',
    className: 'bg-blue-50 text-blue-800 border-blue-300',
    icon: CircleCheckBig
  },
  delivered: {
    label: 'Entregado',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    icon: PackageCheck
  },
  unrepairable: {
    label: 'No tiene arreglo',
    className: 'bg-gray-100 text-gray-800 border-gray-300',
    icon: Ban
  },
  /** Por dentro es "sin arreglo" (se le regresa sin reparar), pero no porque no se pudiera */
  declined: {
    label: 'No quiso reparar',
    className: 'bg-gray-100 text-gray-800 border-gray-300',
    icon: HandCoins
  },
  cancelled: {
    label: 'Cancelado',
    className: 'bg-red-50 text-red-800 border-red-300',
    icon: CircleX
  },
  /** No lo recogieron: se quedó en el taller (para partes o venta) */
  abandoned: {
    label: 'Se quedó en el taller',
    className: 'bg-stone-100 text-stone-800 border-stone-300',
    icon: Archive
  }
}

export function getNoteStatusInfo(status: string): StatusInfo {
  return (
    NOTE_STATUS_INFO[status as NoteStatus] ?? {
      label: status,
      className: 'bg-gray-100 text-gray-800 border-gray-300',
      icon: Clock
    }
  )
}
