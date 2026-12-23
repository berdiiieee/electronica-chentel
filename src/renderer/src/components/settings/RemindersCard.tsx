import type { ReactElement } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SettingsCard } from './SettingsCard'
import { SaveBar } from './SaveBar'
import { useSettingsForm } from './use-settings-form'

const KEYS = ['reminderDays'] as const

/** A los cuántos días de estar listo se sugiere mandarle un recordatorio al cliente. */
export function RemindersCard(): ReactElement {
  const s = useSettingsForm(KEYS)
  const { form } = s

  if (!form) {
    return (
      <SettingsCard title="Recordatorios" description="Cargando…">
        <div className="h-24" />
      </SettingsCard>
    )
  }

  return (
    <SettingsCard
      title="Recordatorios"
      description="Para los equipos listos que nadie ha recogido. Aplica en todas las computadoras."
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="remind-days">Sugerir recordatorio a los</Label>
        <div className="flex items-center gap-3">
          <Input
            id="remind-days"
            inputMode="numeric"
            className="w-24"
            value={String(form.reminderDays)}
            onChange={(e) => s.set('reminderDays', Number(e.target.value.replace(/\D/g, '')) || 0)}
          />
          <span className="text-base">días de estar listo sin que pasen por él</span>
        </div>
        <p className="text-sm text-muted-foreground">
          El programa te avisa a quién toca recordarle; el mensaje solo se manda cuando le das clic.
          El texto del mensaje está en “Mensajes de WhatsApp”.
        </p>
      </div>

      <SaveBar form={s} />
    </SettingsCard>
  )
}
