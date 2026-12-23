import type { ReactElement } from 'react'
import { Label } from '@/components/ui/label'
import { SettingsCard } from './SettingsCard'
import { SaveBar } from './SaveBar'
import { useSettingsForm } from './use-settings-form'

/** Ejemplo con dos aparatos, para que se vea cómo llega un renglón por aparato */
const EXAMPLE: Record<string, string> = {
  folio: 'ID-1024',
  nombre: 'Fernanda Ríos',
  aparato: 'TV LG y Control Sony',
  falla: 'No enciende (TV LG), Drift (Control Sony)',
  aparatos: [
    'APARATO ID-1024-A: TV LG',
    'FALLA: No enciende',
    'DEJÓ: Control, Base',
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
  notas: 'Golpe en la esquina',
  trabajo: 'TV LG: Cambio de fuente de poder; Control Sony: Cambio de joystick',
  costo: '$1,100.00',
  total: '$1,100.00',
  // Casi nadie deja anticipo: el ejemplo lo trae para que se vea dónde sale
  anticipo: '$200.00',
  resta: '$900.00',
  listo_desde: '20/12/2026',
  // Ejemplo de entregar solo uno de los dos (si se llevan todo: "Se entregaron tus 2 equipos.")
  entregados: 'Se entregó:\nAPARATO ID-1024-A: TV LG',
  taller: 'Electrónica Chentel'
}

const TEMPLATES = [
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
  {
    key: 'templateReminder',
    label: 'Recordatorio para que pase',
    when: 'Solo cuando alguien da clic en "Mandar recordatorio". Nunca se manda solo.'
  },
  { key: 'templateDelivered', label: 'Al entregar', when: 'Se manda al entregar el equipo.' }
] as const

const KEYS = TEMPLATES.map((t) => t.key)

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

const VARIABLES: [string, string][] = [
  ['{folio}', 'ID de la nota'],
  ['{nombre}', 'nombre del cliente'],
  ['{aparatos}', 'un renglón por aparato, con lo que dejó (al recibir)'],
  ['{listos}', 'un renglón por aparato con trabajo y costo (listo y recordatorio)'],
  ['{total}', 'suma de los costos'],
  ['{anticipo}', 'lo que dejó a cuenta (solo si dejó)'],
  ['{resta}', 'total menos anticipo (solo si dejó)'],
  ['{listo_desde}', 'fecha en que quedó listo'],
  ['{entregados}', 'lo que se llevó (al entregar)'],
  ['{notas}', 'notas del aparato'],
  ['{horario}', 'horario del taller'],
  ['{taller}', 'nombre del taller']
]

export function MessagesCard(): ReactElement {
  const s = useSettingsForm(KEYS)
  const { form } = s
  if (!form) {
    return (
      <SettingsCard title="Mensajes de WhatsApp" description="Cargando…">
        <div className="h-24" />
      </SettingsCard>
    )
  }
  const vars = {
    ...EXAMPLE,
    horario: s.all?.businessHours ?? '',
    taller: s.all?.businessName ?? EXAMPLE.taller
  }

  return (
    <SettingsCard
      title="Mensajes de WhatsApp"
      description="Lo que se le manda al cliente. Aplica en todas las computadoras."
    >
      <div className="flex flex-col gap-6">
        {TEMPLATES.map((t) => (
          <div key={t.key} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor={t.key}>{t.label}</Label>
              <p className="text-sm text-muted-foreground">{t.when}</p>
              <textarea
                id={t.key}
                rows={8}
                value={form[t.key]}
                onChange={(e) => s.set(t.key, e.target.value)}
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

      <details className="mt-5 rounded-lg border border-border px-4 py-3">
        <summary className="cursor-pointer text-base font-semibold">
          Datos que puedes usar en los mensajes
        </summary>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {VARIABLES.map(([name, what]) => (
            <div key={name} className="contents">
              <dt>
                <code>{name}</code>
              </dt>
              <dd className="text-muted-foreground">{what}</dd>
            </div>
          ))}
        </dl>
      </details>

      <SaveBar form={s} />
    </SettingsCard>
  )
}
