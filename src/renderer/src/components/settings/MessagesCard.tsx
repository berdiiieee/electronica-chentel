import type { ReactElement } from 'react'
import { Ban, Braces, CircleCheck, Clock, PackageCheck, PackagePlus, Undo2 } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { SettingsExpander, SettingsGroup, SettingsLoading } from './rows'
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
  sin_arreglo: [
    'APARATO ID-1024-A: TV LG',
    'FALLA: No enciende',
    'REVISIÓN: $850.00',
    '',
    'APARATO ID-1024-B: Control Sony',
    'FALLA: Drift',
    'REVISIÓN: $250.00'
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
    icon: PackagePlus,
    when: 'Se manda al guardar una nota nueva.'
  },
  {
    key: 'templateReady',
    label: 'Cuando ya está listo',
    icon: CircleCheck,
    when: 'Se manda con "Avisar que está listo".'
  },
  {
    key: 'templateUnrepaired',
    label: 'Cuando no tuvo arreglo',
    icon: Ban,
    when: 'Se manda al marcar "No tiene arreglo", si dejas puesto el aviso.'
  },
  {
    key: 'templateDeclined',
    label: 'Cuando el cliente no quiso la reparación',
    icon: Undo2,
    when: 'Se manda al marcar "El cliente no quiso", si dejas puesto el aviso.'
  },
  {
    key: 'templateReminder',
    label: 'Recordatorio para que pase',
    icon: Clock,
    when: 'Solo cuando alguien da clic en "Mandar recordatorio". Nunca se manda solo.'
  },
  {
    key: 'templateDelivered',
    label: 'Al entregar',
    icon: PackageCheck,
    when: 'Se manda al entregar el equipo.'
  }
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
  ['{sin_arreglo}', 'un renglón por aparato con su revisión (lo que va sin reparar)'],
  ['{total}', 'suma de los costos (si ya se sabe el de todos)'],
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
  if (!form) return <SettingsLoading error={s.loadError} onRetry={s.reload} />
  const vars = {
    ...EXAMPLE,
    horario: s.all?.businessHours ?? '',
    taller: s.all?.businessName ?? EXAMPLE.taller
  }

  return (
    <SettingsGroup description="Lo que se le manda al cliente. Abre un mensaje para cambiarlo. Aplica en todas las computadoras.">
      {TEMPLATES.map((t) => (
        <SettingsExpander
          key={t.key}
          id={`opt-${t.key}`}
          icon={t.icon}
          title={t.label}
          description={t.when}
        >
          <div className="grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={t.key}>Mensaje</Label>
              <textarea
                id={t.key}
                rows={10}
                value={form[t.key]}
                onChange={(e) => s.set(t.key, e.target.value)}
                className="flex-1 rounded-lg border border-black/[0.09] bg-card px-3 py-2 font-mono text-sm leading-relaxed shadow-[inset_0_-1px_0_#8a8a8a] outline-none hover:bg-[#fbfbfb] focus-visible:bg-card focus-visible:shadow-[inset_0_-2px_0_var(--color-primary)]"
              />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-base font-semibold">Así le llega al cliente (ejemplo)</span>
              <pre className="flex-1 rounded-lg bg-[#e7f6e7] px-3 py-2 font-sans text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                {preview(form[t.key], vars)}
              </pre>
              <p className="text-sm text-muted-foreground">Las líneas sin dato no se mandan.</p>
            </div>
          </div>
        </SettingsExpander>
      ))}

      <SettingsExpander
        icon={Braces}
        title="Datos que puedes usar en los mensajes"
        description="Se cambian solos por lo que diga la nota"
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {VARIABLES.map(([name, what]) => (
            <div key={name} className="contents">
              <dt>
                <code>{name}</code>
              </dt>
              <dd className="text-muted-foreground">{what}</dd>
            </div>
          ))}
        </dl>
      </SettingsExpander>

      <SaveBar form={s} />
    </SettingsGroup>
  )
}
