import type { ReactElement } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SettingsCard } from './SettingsCard'
import { SaveBar } from './SaveBar'
import { useSettingsForm } from './use-settings-form'

const KEYS = ['businessName', 'businessHours', 'warrantyDays'] as const

/** Nombre, horario y garantía: salen en los mensajes y al entregar. */
export function BusinessCard(): ReactElement {
  const s = useSettingsForm(KEYS)
  const { form } = s
  return (
    <SettingsCard
      title="Taller"
      description="Salen en los mensajes de WhatsApp y al entregar. Aplica en todas las computadoras."
    >
      {form ? (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_1fr_10rem]">
            <div className="flex flex-col gap-2">
              <Label htmlFor="biz-name">Nombre del taller</Label>
              <Input
                id="biz-name"
                value={form.businessName}
                onChange={(e) => s.set('businessName', e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="biz-hours">Horario</Label>
              <Input
                id="biz-hours"
                value={form.businessHours}
                onChange={(e) => s.set('businessHours', e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="biz-warranty">Días de garantía</Label>
              <Input
                id="biz-warranty"
                inputMode="numeric"
                value={String(form.warrantyDays)}
                onChange={(e) =>
                  s.set('warrantyDays', Number(e.target.value.replace(/\D/g, '')) || 0)
                }
              />
            </div>
          </div>
          <SaveBar form={s} />
        </>
      ) : (
        <p className="text-base text-muted-foreground">Cargando…</p>
      )}
    </SettingsCard>
  )
}
