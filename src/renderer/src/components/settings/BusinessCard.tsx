import type { ReactElement } from 'react'
import { Clock, ShieldCheck, Store } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { SettingsGroup, SettingsLoading, SettingsRow } from './rows'
import { SaveBar } from './SaveBar'
import { useSettingsForm } from './use-settings-form'

const KEYS = ['businessName', 'businessHours', 'warrantyDays'] as const

/** Nombre, horario y garantía: salen en los mensajes y al entregar. */
export function BusinessCard(): ReactElement {
  const s = useSettingsForm(KEYS)
  const { form } = s
  if (!form) return <SettingsLoading error={s.loadError} onRetry={s.reload} />
  return (
    <SettingsGroup description="Salen en los mensajes de WhatsApp y al entregar. Aplica en todas las computadoras.">
      <SettingsRow
        id="opt-nombre"
        icon={Store}
        title="Nombre del taller"
        description="Sale en los mensajes y en la etiqueta"
        htmlFor="biz-name"
      >
        <Input
          id="biz-name"
          className="w-80"
          value={form.businessName}
          onChange={(e) => s.set('businessName', e.target.value)}
        />
      </SettingsRow>
      <SettingsRow
        id="opt-horario"
        icon={Clock}
        title="Horario"
        description="Se le dice al cliente para que pase por su equipo"
        htmlFor="biz-hours"
      >
        <Input
          id="biz-hours"
          className="w-80"
          value={form.businessHours}
          onChange={(e) => s.set('businessHours', e.target.value)}
        />
      </SettingsRow>
      <SettingsRow
        id="opt-garantia"
        icon={ShieldCheck}
        title="Días de garantía"
        description="Se cuentan desde el día en que se entrega"
        htmlFor="biz-warranty"
      >
        <Input
          id="biz-warranty"
          inputMode="numeric"
          className="w-24"
          value={String(form.warrantyDays)}
          onChange={(e) => s.set('warrantyDays', Number(e.target.value.replace(/\D/g, '')) || 0)}
        />
        <span className="text-base">días</span>
      </SettingsRow>
      <SaveBar form={s} />
    </SettingsGroup>
  )
}
