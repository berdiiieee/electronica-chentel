import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { normalizeText } from '@/lib/format'
import { listEdit, type ListEdit } from '@/lib/hidden-suggestions'
import { useLiveRefresh } from '@/lib/system'
import type { DeviceSuggestions, DeviceTypeResponse } from '@/types'

/** Lo que se sugiere de un aparato (tipo, marca, falla y lo que deja): al capturarlo y al editarlo. */

export interface DeviceTypes {
  /** Los nombres para la lista, sin los que se quitaron */
  names: string[]
  /** También se encuentra por sus sinónimos: "tele" → "TV / Television" */
  searchText: (name: string) => string
  /** Nombre oficial si lo escrito coincide con un aparato o con uno de sus sinónimos */
  resolve: (text: string) => string | null
  edit: ListEdit
}

export function useDeviceTypes(): DeviceTypes {
  const [types, setTypes] = useState<DeviceTypeResponse[]>([])
  const load = useCallback((): void => {
    api<DeviceTypeResponse[]>('/device-types')
      .then((data) => setTypes(data.filter((d) => d.name !== 'Otro...')))
      .catch(() =>
        toast({
          title: 'No se pudo cargar la lista de aparatos',
          description: 'Puedes escribir el aparato a mano.',
          variant: 'destructive'
        })
      )
  }, [])
  useEffect(load, [load])
  // Quitaron un aparato de la lista en la otra PC
  useLiveRefresh(['HiddenSuggestion'], load)

  return useMemo(
    () => ({
      names: types.filter((d) => !d.hidden).map((d) => d.name),
      searchText: (name) => {
        const type = types.find((d) => d.name === name)
        return [name, ...(type?.synonyms.map((s) => s.name) ?? [])].join(' ')
      },
      resolve: (text) => {
        const q = normalizeText(text)
        if (!q) return null
        const found = types.find(
          (d) => normalizeText(d.name) === q || d.synonyms.some((s) => normalizeText(s.name) === q)
        )
        return found?.name ?? null
      },
      edit: listEdit(
        { list: 'device' },
        types.filter((d) => d.hidden).map((d) => d.name),
        load
      )
    }),
    [types, load]
  )
}

export interface DeviceLists {
  brands: string[]
  defects: string[]
  accessories: string[]
  /** Clic derecho: quitar algo de cada lista */
  editBrands: ListEdit
  editDefects: ListEdit
  editAccessories: ListEdit
}

/** Lo más usado con ese aparato (su nombre oficial, o lo escrito) */
export function useDeviceLists(device: string): DeviceLists {
  const key = device.trim()
  const [found, setFound] = useState<{ key: string; data: DeviceSuggestions } | null>(null)
  const load = useCallback((): void => {
    if (!key) return
    api<DeviceSuggestions>(`/device-types/${encodeURIComponent(key)}/suggestions`)
      .then((data) => setFound({ key, data }))
      .catch(() => undefined)
  }, [key])
  useEffect(() => {
    const timer = setTimeout(load, 200)
    return () => clearTimeout(timer)
  }, [load])
  // Quitaron algo de estas listas en otro aparato de la nota, o en la otra PC
  useLiveRefresh(['HiddenSuggestion'], load)
  const data = key && found?.key === key ? found.data : null
  return {
    brands: data?.brands ?? [],
    defects: data?.defects ?? [],
    accessories: data?.accessories ?? [],
    editBrands: listEdit({ list: 'brand', device: key }, data?.hidden?.brands, load),
    editDefects: listEdit({ list: 'defect', device: key }, data?.hidden?.defects, load),
    editAccessories: listEdit({ list: 'accessory', device: key }, data?.hidden?.accessories, load)
  }
}
