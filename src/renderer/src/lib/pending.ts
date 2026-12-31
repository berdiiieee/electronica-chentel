/** Pendientes del taller (GET /service-notes/pending): la barra de Notas y la campana del menú. */
import { createContext, useContext } from 'react'
import { periodName, SHORT_PRESETS, type Period, type PeriodUnit } from '@/lib/period'

/** open: todo lo que falta | repair: por reparar | notify: listo sin avisar | pickup: no ha pasado */
export type PendingKind = 'open' | 'repair' | 'notify' | 'pickup'

/** Cómo se dice en la lista filtrada */
export const PENDING_LABEL: Record<PendingKind, string> = {
  open: 'Sin entregar',
  repair: 'Por reparar',
  notify: 'Listos sin avisar',
  pickup: 'Avisados que no han pasado'
}

export interface Pending {
  /** Aparatos que entraron en el periodo (sin los cancelados) y los que siguen aquí */
  received: number
  open: number
  inRepair: number
  toNotify: number
  notPicked: number
  oldest: { noteId: string; ticketNumber: string; date: string } | null
  /** Avisos de hoy, sin importar el periodo */
  remind: number
  remindDays: number
  failedNotices: number
}

export interface PendingState {
  period: Period
  setPeriod: (p: Period) => void
  /** Con el periodo del que son: al cambiarlo, los de antes siguen diciendo de cuándo eran */
  data: (Pending & { period: Period }) | null
  reload: () => void
}

export const PendingContext = createContext<PendingState | null>(null)

export function usePending(): PendingState {
  const ctx = useContext(PendingContext)
  if (!ctx) throw new Error('usePending va dentro de PendingProvider')
  return ctx
}

/** "Esta semana quedan 5 de 12 aparatos" */
export function pendingHeadline(p: Pending & { period: Period }): string {
  const { period } = p
  const name = periodName(period)
  const sep = period.kind === 'picked' ? ': ' : ' '
  if (p.received === 0)
    return `${name}${sep}no ${period.kind === 'picked' ? 'entró' : 'ha entrado'} nada`
  if (p.open === 0) return `${name}: todo entregado`
  return `${name}${sep}${p.open === 1 ? 'queda' : 'quedan'} ${p.open} de ${p.received} ${p.received === 1 ? 'aparato' : 'aparatos'}`
}

/** Los datos de la barra, solo los que no están en cero */
export function pendingParts(p: Pending): { kind: PendingKind; text: string }[] {
  const parts: { kind: PendingKind; n: number; text: string }[] = [
    { kind: 'repair', n: p.inRepair, text: 'por reparar' },
    {
      kind: 'notify',
      n: p.toNotify,
      text: p.toNotify === 1 ? 'listo sin avisar' : 'listos sin avisar'
    },
    { kind: 'pickup', n: p.notPicked, text: p.notPicked === 1 ? 'no ha pasado' : 'no han pasado' }
  ]
  return parts.filter((x) => x.n > 0).map((x) => ({ kind: x.kind, text: `${x.n} ${x.text}` }))
}

/* Qué periodo se eligió: cada PC lo recuerda. Si fue uno del calendario (una semana de antes) se
   guarda solo su tamaño: al volver a abrir el programa se ve la semana en la que se está. */
const PERIOD_KEY = 'chentel-pending-period'
const PRESET_OF: Record<PeriodUnit, Period> = {
  day: { kind: 'today' },
  week: { kind: 'week' },
  month: { kind: 'month' },
  year: { kind: 'month' }
}

export function savedPendingPeriod(): Period {
  const v = localStorage.getItem(PERIOD_KEY)
  const known = SHORT_PRESETS.find((p) => p.value === v)
  return { kind: known?.value ?? 'week' }
}

export function savePendingPeriod(p: Period): void {
  const keep = p.kind === 'picked' ? PRESET_OF[p.unit] : p
  localStorage.setItem(PERIOD_KEY, keep.kind)
}

const SEEN_KEY = 'chentel-pending-seen'

/** true solo la primera vez que se pregunta en el día (para el aviso chico) */
export function firstTimeToday(today: string): boolean {
  if (localStorage.getItem(SEEN_KEY) === today) return false
  localStorage.setItem(SEEN_KEY, today)
  return true
}
