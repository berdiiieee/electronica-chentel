import { useEffect, useState, type ReactElement } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import type { AppSettings } from '@/types'
import { SettingsCard } from './SettingsCard'

/** Ejemplo con dos aparatos, para que se vea cómo llega un renglón por aparato */
const EXAMPLE: Record<string, string> = {
  folio: 'ID-1024',
  nombre: 'Fernanda Ríos',
  aparato: 'TV LG y Control Sony',
  falla: 'No enciende (TV LG), Drift (Control Sony)',
  aparatos: [
    'APARATO ID-1024-A: TV LG',
    'FALLA: No enciende',
    'APARATO ID-1024-B: Control Sony',
    'FALLA: Drift'
  ].join('\n'),
  listos: [
    'APARATO ID-1024-A: TV LG',
    'FALLA: No enciende',
    'TRABAJO: Cambio de fuente de poder',
    'COSTO: $850.00',
    '',
    'APARATO ID-1024-B: Control Sony',
    'FALLA: Drift',
    'TRABAJO: Cambio de joystick',
    'COSTO: $250.00'
  ].join('\n'),
  notas: 'Trae control remoto',
  trabajo: 'TV LG: Cambio de fuente de poder; Control Sony: Cambio de joystick',
  costo: '$1,100.00',
  total: '$1,100.00',
  // Ejemplo de entregar solo uno de los dos (si se llevan todo: "Se entregaron tus 2 equipos.")
  entregados: 'Se entregó:\nAPARATO ID-1024-A: TV LG',
  taller: 'Electrónica Chentel'
}

const TEMPLATES: {
  key: 'templateReceived' | 'templateReady' | 'templateDelivered'
  label: string
  when: string
}[] = [
  {
    key: 'templateReceived',
    label: 'Al recibir el equipo',
    when: 'Se manda al guardar una nota nueva.'
  },
  {
    key: 'templateReady',
    label: 'Cuando ya está listo',
    when: 'Se manda con "Avisar que está listo".'
  },
  { key: 'templateDelivered', label: 'Al entregar', when: 'Se manda al entregar el equipo.' }
]

/** Igual que en el servidor: las líneas cuyos datos quedan vacíos se quitan. */
function preview(template: string, vars: Record<string, string>): string {
  return template
    .split('\n')
    .filter((line) => {
      const names = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
      return names.length === 0 || names.some((n) => (vars[n] ?? '').trim())
    })
    .map((line) => line.replace(/\{(\w+)\}/g, (_, n: string) => vars[n] ?? ''))
    .join('\n')
}

export function MessagesCard(): ReactElement {
  const [saved, setSaved] = useState<AppSettings | null>(null)
  const [form, setForm] = useState<AppSettings | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api<AppSettings>('/settings')
      .then((s) => {
        setSaved(s)
        setForm(s)
      })
      .catch((err) =>
        toast({
          title: 'No se pudo cargar la configuración',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      )
  }, [])

  if (!form || !saved) {
    return (
      <SettingsCard title="Taller y mensajes de WhatsApp" description="Cargando…">
        <div className="h-24" />
      </SettingsCard>
    )
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]): void =>
    setForm((f) => (f ? { ...f, [key]: value } : f))

  async function save(): Promise<void> {
    if (!form) return
    setSaving(true)
    try {
      const next = await api<AppSettings>('/settings', {
        method: 'PUT',
        body: JSON.stringify(form)
      })
      setSaved(next)
      setForm(next)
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

  const vars = { ...EXAMPLE, horario: form.businessHours, taller: form.businessName }

  return (
    <SettingsCard
      title="Taller y mensajes de WhatsApp"
      description="Datos del taller y lo que se le manda al cliente. Aplica en todas las computadoras."
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_1fr_10rem]">
        <div className="flex flex-col gap-2">
          <Label htmlFor="biz-name">Nombre del taller</Label>
          <Input
            id="biz-name"
            value={form.businessName}
            onChange={(e) => set('businessName', e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="biz-hours">Horario</Label>
          <Input
            id="biz-hours"
            value={form.businessHours}
            onChange={(e) => set('businessHours', e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="biz-warranty">Días de garantía</Label>
          <Input
            id="biz-warranty"
            inputMode="numeric"
            value={String(form.warrantyDays)}
            onChange={(e) => set('warrantyDays', Number(e.target.value.replace(/\D/g, '')) || 0)}
          />
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6">
        {TEMPLATES.map((t) => (
          <div key={t.key} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor={t.key}>{t.label}</Label>
              <p className="text-sm text-muted-foreground">{t.when}</p>
              <textarea
                id={t.key}
                rows={7}
                value={form[t.key]}
                onChange={(e) => set(t.key, e.target.value)}
                className="rounded-lg border border-input bg-card px-3 py-2 font-mono text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-base font-semibold">Así le llega al cliente (ejemplo)</span>
              <p className="text-sm text-muted-foreground">Las líneas sin dato no se mandan.</p>
              <pre className="flex-1 rounded-lg bg-[#e7f6e7] px-3 py-2 font-sans text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                {preview(form[t.key], vars)}
              </pre>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        Datos que puedes usar: <code>{'{folio}'}</code> <code>{'{nombre}'}</code>{' '}
        <code>{'{aparatos}'}</code> (un renglón por aparato, al recibir) <code>{'{listos}'}</code>{' '}
        (un renglón por aparato con trabajo y costo, al avisar) <code>{'{total}'}</code>{' '}
        <code>{'{aparato}'}</code> <code>{'{falla}'}</code> <code>{'{notas}'}</code>{' '}
        <code>{'{trabajo}'}</code> <code>{'{costo}'}</code> <code>{'{horario}'}</code>{' '}
        <code>{'{taller}'}</code>
      </p>

      <div className="mt-5 flex justify-end gap-3">
        <Button variant="outline" disabled={!dirty || saving} onClick={() => setForm(saved)}>
          Descartar cambios
        </Button>
        <Button disabled={!dirty || saving} onClick={save}>
          {saving ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
    </SettingsCard>
  )
}
