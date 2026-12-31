import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { api } from '@/lib/api'
import {
  clientPhones,
  EMPTY_CLIENT,
  matchesClient,
  needsCheck,
  phoneChecked,
  phoneComplete,
  type NoteClient
} from '@/lib/note-client'
import type { ClientSearchPage, ClientSearchResult } from '@/types'

const searchClients = (query: string): Promise<ClientSearchPage> =>
  api<ClientSearchPage>(`/clients/search?q=${encodeURIComponent(query)}`)

export interface ClientMatches {
  clients: ClientSearchResult[]
  /** Cuántos hay con `query` (la lista solo trae los primeros) */
  total: number
  /** Lo último que se buscó: mientras llega la respuesta puede ser lo que se escribió antes */
  query: string
  /** Falta la respuesta de lo que está escrito ahora */
  searching: boolean
  error: string
}

const NOTHING: ClientMatches = { clients: [], total: 0, query: '', searching: false, error: '' }

/** Los clientes que coinciden con lo que se va escribiendo ('' = no buscar). */
export function useClientSearch(query: string): ClientMatches {
  const [found, setFound] = useState(NOTHING)
  useEffect(() => {
    if (!query) return
    // Una respuesta atrasada de lo que se escribió antes ya no cuenta
    let current = true
    const timer = setTimeout(() => {
      searchClients(query)
        .then((page) => {
          if (current) setFound({ ...NOTHING, query, ...page })
        })
        .catch((err) => {
          const error = err instanceof Error ? err.message : 'No se pudo buscar'
          if (current) setFound({ ...NOTHING, query, error })
        })
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])

  if (!query) return NOTHING
  if (found.query === query) return found
  // Mientras llega la nueva: de los que ya se veían, los que siguen coincidiendo
  const clients = found.clients.filter((c) => matchesClient(c, query))
  return { ...found, clients, searching: true, error: '' }
}

export interface NoteClientForm {
  state: NoteClient
  set: Dispatch<SetStateAction<NoteClient>>
  byName: ClientMatches
  byPhone: ClientMatches
}

/** El nombre y el teléfono de la nota, con los clientes que coinciden con cada uno. */
export function useNoteClient(start: NoteClient = EMPTY_CLIENT): NoteClientForm {
  const [state, set] = useState(start)
  const name = state.name.trim()
  const byName = useClientSearch(!state.client && name.length >= 2 ? name : '')
  const partialPhone = !state.client && state.phone.length >= 3 && !phoneComplete(state)
  const byPhone = useClientSearch(partialPhone ? state.phone : '')

  // Con el teléfono completo se pregunta de quién es
  const unknown = needsCheck(state) ? state.phone : ''
  useEffect(() => {
    if (!unknown) return
    let current = true
    searchClients(unknown)
      .then(({ clients }) => {
        const owner = clients.find((c) => clientPhones(c).some((p) => p.phone === unknown))
        if (current) set((s) => phoneChecked(s, unknown, owner ?? null))
      })
      // Si no se pudo preguntar, el servidor lo revisa al guardar
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [unknown])

  return { state, set, byName, byPhone }
}
