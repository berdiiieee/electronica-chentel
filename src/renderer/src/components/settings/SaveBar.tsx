import type { ReactElement } from 'react'
import { CircleCheck, CircleDot, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { bottomBarRef } from '@/lib/bottom-bar'
import type { AppSettings } from '@/types'
import type { SettingsForm } from './use-settings-form'

/**
 * Al pie de la sección, siempre a la vista: dice si ya está todo guardado, si hay cambios
 * pendientes o si se está guardando, con "Descartar cambios" y "Guardar".
 */
export function SaveBar<K extends keyof AppSettings>({
  form
}: Readonly<{ form: SettingsForm<K> }>): ReactElement {
  return (
    <div
      ref={bottomBarRef}
      className="sticky bottom-0 z-10 mt-1 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-border bg-card px-4 py-3"
    >
      <span className="mr-auto flex items-center gap-2 text-base" aria-live="polite">
        {form.saving ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden /> Guardando…
          </>
        ) : form.dirty ? (
          <>
            <CircleDot className="size-5 text-warning" aria-hidden />
            <span className="font-semibold">Hay cambios sin guardar</span>
          </>
        ) : (
          <>
            <CircleCheck className="size-5 text-success" aria-hidden />
            <span className="text-muted-foreground">Todo está guardado</span>
          </>
        )}
      </span>
      <Button variant="outline" disabled={!form.dirty || form.saving} onClick={form.discard}>
        Descartar cambios
      </Button>
      <Button data-main-key disabled={!form.dirty || form.saving} onClick={() => void form.save()}>
        {form.saving ? 'Guardando…' : 'Guardar'}
      </Button>
    </div>
  )
}
