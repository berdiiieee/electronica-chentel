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
    className: 'bg-amber-200 text-amber-950 border-amber-500',
    icon: Wrench
  },
  completed: {
    label: 'Listo para entregar',
    className: 'bg-blue-200 text-blue-950 border-blue-500',
    icon: CircleCheckBig
  },
  delivered: {
    label: 'Entregado',
    className: 'bg-emerald-200 text-emerald-950 border-emerald-500',
    icon: PackageCheck
  },
  unrepairable: {
    label: 'No tiene arreglo',
    className: 'bg-gray-200 text-gray-900 border-gray-400',
    icon: Ban
  },
  /** Por dentro es "sin arreglo" (se le regresa sin reparar), pero no porque no se pudiera */
  declined: {
    label: 'No quiso reparar',
    className: 'bg-gray-200 text-gray-900 border-gray-400',
    icon: HandCoins
  },
  cancelled: {
    label: 'Cancelado',
    className: 'bg-red-100 text-red-900 border-red-400',
    icon: CircleX
  },
  /** No lo recogieron: se quedó en el taller (para partes o venta) */
  abandoned: {
    label: 'Se quedó en el taller',
    className: 'bg-stone-200 text-stone-900 border-stone-400',
    icon: Archive
  }
}

export function getNoteStatusInfo(status: string): StatusInfo {
  return (
    NOTE_STATUS_INFO[status as NoteStatus] ?? {
      label: status,
      className: 'bg-gray-200 text-gray-900 border-gray-400',
      icon: Clock
    }
  )
}
