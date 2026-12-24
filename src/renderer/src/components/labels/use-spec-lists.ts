import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { normalizeText } from '@/lib/format'
import { listEdit, type ListEdit, type SuggestionList } from '@/lib/hidden-suggestions'
import { useLiveRefresh } from '@/lib/system'
import {
  CPU_OPTIONS,
  MODEL_OPTIONS,
  OS_OPTIONS,
  RAM_OPTIONS,
  STORAGE_OPTIONS
} from './spec-options'

type SpecList = 'model' | 'cpu' | 'ram' | 'storage' | 'os'

/** Lo que necesita Autocomplete: qué sugerir y cómo quitar algo con clic derecho */
interface EditableList {
  suggestions: readonly string[]
  edit: ListEdit
}

const OPTIONS: Record<SpecList, readonly string[]> = {
  model: MODEL_OPTIONS,
  cpu: CPU_OPTIONS,
  ram: RAM_OPTIONS,
  storage: STORAGE_OPTIONS,
  os: OS_OPTIONS
}

/** Las listas de los datos de una laptop o PC, sin lo que se les quitó con clic derecho. */
export function useSpecLists(): Record<SpecList, EditableList> {
  const [hidden, setHidden] = useState<{ list: SuggestionList; name: string }[]>([])

  // Si no se puede saber qué se quitó, salen completas
  const load = useCallback((): void => {
    api<typeof hidden>('/suggestions/hidden', { quiet: true })
      .then(setHidden)
      .catch(() => undefined)
  }, [])
  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])
  useLiveRefresh(['HiddenSuggestion'], load)

  return useMemo(() => {
    const listOf = (list: SpecList): EditableList => {
      const removed = hidden.filter((h) => h.list === list).map((h) => h.name)
      const keys = new Set(removed.map(normalizeText))
      return {
        suggestions: OPTIONS[list].filter((o) => !keys.has(normalizeText(o))),
        edit: listEdit({ list }, removed, load)
      }
    }
    return {
      model: listOf('model'),
      cpu: listOf('cpu'),
      ram: listOf('ram'),
      storage: listOf('storage'),
      os: listOf('os')
    }
  }, [hidden, load])
}
