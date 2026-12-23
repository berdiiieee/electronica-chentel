import type { ReactElement } from 'react'
import { Button } from '@/components/ui/button'
import type { AppSettings } from '@/types'
import type { SettingsForm } from './use-settings-form'

/** "Descartar cambios" y "Guardar" al pie de una tarjeta de configuración. */
export function SaveBar<K extends keyof AppSettings>({
  form
}: Readonly<{ form: SettingsForm<K> }>): ReactElement {
  return (
    <div className="mt-5 flex items-center justify-end gap-3">
      {form.dirty && (
        <span className="mr-auto text-base text-muted-foreground">Hay cambios sin guardar</span>
      )}
      <Button variant="outline" disabled={!form.dirty || form.saving} onClick={form.discard}>
        Descartar cambios
      </Button>
      <Button disabled={!form.dirty || form.saving} onClick={() => void form.save()}>
        {form.saving ? 'Guardando…' : 'Guardar'}
      </Button>
    </div>
  )
}
