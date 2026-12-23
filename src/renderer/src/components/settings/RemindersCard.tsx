import type { ReactElement } from 'react'
import { BellRing, MessageCircle } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { SettingsGroup, SettingsLoading, SettingsRow } from './rows'
import { SaveBar } from './SaveBar'
import { useSettingsForm } from './use-settings-form'

const KEYS = ['reminderDays'] as const

/** A los cuántos días de estar listo se sugiere mandarle un recordatorio al cliente. */
export function RemindersCard(): ReactElement {
  const s = useSettingsForm(KEYS)
  const { form } = s
  if (!form) return <SettingsLoading error={s.loadError} onRetry={s.reload} />

  return (
    <SettingsGroup description="Para los equipos listos que nadie ha recogido. Aplica en todas las computadoras.">
      <SettingsRow
        id="opt-recordar"
        icon={BellRing}
        title="Sugerir recordatorio a los"
        description="Días de estar listo sin que pasen por él"
        htmlFor="remind-days"
      >
        <Input
          id="remind-days"
          inputMode="numeric"
          className="w-24"
          value={String(form.reminderDays)}
          onChange={(e) => s.set('reminderDays', Number(e.target.value.replace(/\D/g, '')) || 0)}
        />
        <span className="text-base">días</span>
      </SettingsRow>
      <SettingsRow
        icon={MessageCircle}
        title="Nunca se mandan solos"
        description="El programa avisa a quién toca recordarle; el mensaje sale cuando le das clic. El texto está en “Mensajes de WhatsApp”."
      />
      <SaveBar form={s} />
    </SettingsGroup>
  )
}
