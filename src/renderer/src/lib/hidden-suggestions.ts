import { toast } from '@/hooks/use-toast'
import { api } from './api'

/** Listas de sugerencias de las que se puede quitar algo (server/src/services/hidden-suggestions.ts) */
export type SuggestionList =
  | 'device'
  | 'brand'
  | 'defect'
  | 'accessory'
  | 'model'
  | 'cpu'
  | 'ram'
  | 'storage'
  | 'os'

/** Para que de una lista se pueda quitar algo con clic derecho, y regresarlo */
export interface ListEdit {
  /** Lo que ya se quitó: no se sugiere, pero si alguien lo escribe se puede regresar */
  hidden: readonly string[]
  remove: (name: string) => void
  restore: (name: string) => void
}

/** Marca, falla y accesorios son de cada aparato: hay que decir de cuál */
interface Target {
  list: SuggestionList
  device?: string
}

/** Lo de las notas es lo que preocupa al quitar algo; las de Etiquetas no salen de las notas */
const IN_NOTES: SuggestionList[] = ['device', 'brand', 'defect', 'accessory']

async function setHidden(
  target: Target,
  name: string,
  hidden: boolean,
  reload: () => void
): Promise<void> {
  try {
    await api('/suggestions/hidden', {
      method: 'PUT',
      body: JSON.stringify({ ...target, name, hidden })
    })
    reload()
    toast(
      hidden
        ? {
            title: `“${name}” ya no sale en la lista`,
            description: IN_NOTES.includes(target.list)
              ? 'Las notas que ya lo tienen no cambian.'
              : 'Si hace falta, se puede escribir a mano.',
            action: {
              label: 'Deshacer',
              onClick: () => void setHidden(target, name, false, reload)
            }
          }
        : { title: `“${name}” regresó a la lista` }
    )
  } catch (err) {
    toast({
      title: hidden ? `No se pudo quitar “${name}”` : `No se pudo regresar “${name}”`,
      description: err instanceof Error ? err.message : undefined,
      variant: 'destructive'
    })
  }
}

/** `reload` vuelve a pedir la lista: se llama cuando algo ya se quitó o ya regresó. */
export function listEdit(
  target: Target,
  hidden: readonly string[] | undefined,
  reload: () => void
): ListEdit {
  return {
    hidden: hidden ?? [],
    remove: (name) => void setHidden(target, name, true, reload),
    restore: (name) => void setHidden(target, name, false, reload)
  }
}
