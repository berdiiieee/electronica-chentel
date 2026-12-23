import { useContext, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import type { AppSettings } from '@/types'
import { UnsavedContext } from './unsaved'

export interface SettingsForm<K extends keyof AppSettings> {
  form: Pick<AppSettings, K> | null
  /** Toda la configuración como se cargó (para ejemplos que usan otros datos) */
  all: AppSettings | null
  set: <F extends K>(key: F, value: AppSettings[F]) => void
  dirty: boolean
  saving: boolean
  save: () => Promise<void>
  discard: () => void
  /** No se pudo cargar: qué pasó, y para pedirla otra vez */
  loadError: string
  reload: () => void
}

/**
 * Una parte de la configuración compartida: cada tarjeta carga y guarda solo sus datos,
 * así guardar una no pisa lo que se está escribiendo en otra.
 */
export function useSettingsForm<K extends keyof AppSettings>(keys: readonly K[]): SettingsForm<K> {
  const [saved, setSaved] = useState<Pick<AppSettings, K> | null>(null)
  const [form, setForm] = useState<Pick<AppSettings, K> | null>(null)
  const [saving, setSaving] = useState(false)
  const [all, setAll] = useState<AppSettings | null>(null)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const keyList = keys.join(',')

  useEffect(() => {
    const pick = keyList.split(',') as K[]
    api<AppSettings>('/settings')
      .then((s) => {
        const part = Object.fromEntries(pick.map((k) => [k, s[k]])) as Pick<AppSettings, K>
        setSaved(part)
        setForm(part)
        setAll(s)
      })
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la configuración')
      )
  }, [keyList, attempt])

  const dirty = !!form && JSON.stringify(form) !== JSON.stringify(saved)
  const reportUnsaved = useContext(UnsavedContext)
  useEffect(() => {
    reportUnsaved(dirty)
    return () => reportUnsaved(false)
  }, [dirty, reportUnsaved])

  async function save(): Promise<void> {
    if (!form) return
    setSaving(true)
    try {
      const next = await api<AppSettings>('/settings', {
        method: 'PUT',
        body: JSON.stringify(form)
      })
      const part = Object.fromEntries((Object.keys(form) as K[]).map((k) => [k, next[k]])) as Pick<
        AppSettings,
        K
      >
      setSaved(part)
      setForm(part)
      toast({ title: 'Configuración guardada', description: 'Aplica en todas las computadoras.' })
    } catch (err) {
      toast({
        title: 'No se pudo guardar',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    } finally {
      setSaving(false)
    }
  }

  return {
    form,
    all,
    set: (key, value) => setForm((f) => (f ? { ...f, [key]: value } : f)),
    dirty,
    saving,
    save,
    discard: () => setForm(saved),
    loadError,
    reload: () => {
      setLoadError('')
      setAttempt((n) => n + 1)
    }
  }
}
