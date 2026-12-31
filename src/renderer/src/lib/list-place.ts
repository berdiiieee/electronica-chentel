import { useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import type { PendingKind } from '@/lib/pending'
import type { Period } from '@/lib/period'

/**
 * El lugar en el que se iba en una lista (Notas, Clientes): al regresar de una nota o de una ficha
 * siguen la búsqueda, el filtro de fecha, lo que ya se había bajado y el renglón. Por el menú, con F3 o con F4 se
 * empieza limpio. Solo mientras el programa está abierto.
 */
interface ListPlace {
  search: string
  /** El filtro de fecha y el de la barra de pendientes (solo Notas) */
  period: Period | null
  pending: PendingKind | null
  /** De qué pestaña o búsqueda son `top`, `through` y `shown` */
  view: string
  /** Hasta dónde se había bajado (px) */
  top: number
  /** Última nota ya cargada (ver use-note-pages.ts) */
  through: string | null
  /** Renglones ya dibujados */
  shown: number
}

const START: ListPlace = {
  search: '',
  period: null,
  pending: null,
  view: '',
  top: 0,
  through: null,
  shown: 0
}
const places = new Map<string, ListPlace>()

/** Con esto en el `state` de la liga, la lista sabe que se está regresando a ella */
export const GO_BACK = { back: true }

export function recallPlace(list: string): ListPlace {
  return places.get(list) ?? START
}

export function rememberPlace(list: string, patch: Partial<ListPlace>): void {
  places.set(list, { ...recallPlace(list), ...patch })
}

/** true si se llegó con "Regresar" (o con el botón de atrás del mouse), no por el menú */
export function useCameBack(): boolean {
  const back = (useLocation().state as { back?: boolean } | null)?.back
  return useNavigationType() === 'POP' || !!back
}

/** Dónde se quedó esta lista al abrirla. Al entrar por el menú se olvidan todas. */
export function useListPlace(list: string): ListPlace {
  const back = useCameBack()
  const [place] = useState(() => {
    if (!back) places.clear()
    return recallPlace(list)
  })
  return place
}
