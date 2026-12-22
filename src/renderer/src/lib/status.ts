import {
  Ban,
  CircleCheckBig,
  CircleX,
  Clock,
  PackageCheck,
  Wrench,
  type LucideIcon
} from 'lucide-react'

export type NoteStatus = 'pending' | 'completed' | 'delivered' | 'cancelled' | 'unrepairable'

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
  cancelled: {
    label: 'Cancelado',
    className: 'bg-red-50 text-red-800 border-red-300',
    icon: CircleX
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
