import { z } from 'zod'
import prisma from '../lib/prisma'

/**
 * Configuración compartida por todas las PCs. Se guarda en la tabla `settings`
 * (una fila por clave, valor en JSON). Las claves internas (PIN, llaves) NO
 * pasan por aquí y nunca se devuelven a la pantalla.
 */
export const settingsSchema = z.object({
  businessName: z.string().trim().min(1, 'Escribe el nombre del taller').max(80),
  businessHours: z.string().trim().max(120),
  warrantyDays: z.coerce
    .number({ invalid_type_error: 'Los días de garantía deben ser un número' })
    .int('Los días de garantía deben ser un número entero')
    .min(0, 'Los días de garantía no pueden ser negativos')
    .max(730, 'Máximo 730 días de garantía'),
  templateReceived: z
    .string()
    .trim()
    .min(1, 'El mensaje de recibido no puede quedar vacío')
    .max(1000),
  templateReady: z.string().trim().min(1, 'El mensaje de listo no puede quedar vacío').max(1000),
  templateUnrepaired: z
    .string()
    .trim()
    .min(1, 'El mensaje de sin arreglo no puede quedar vacío')
    .max(1000),
  templateDeclined: z
    .string()
    .trim()
    .min(1, 'El mensaje de sin reparar no puede quedar vacío')
    .max(1000),
  templateDelivered: z
    .string()
    .trim()
    .min(1, 'El mensaje de entregado no puede quedar vacío')
    .max(1000),
  templateReminder: z
    .string()
    .trim()
    .min(1, 'El mensaje de recordatorio no puede quedar vacío')
    .max(1000),
  /** A los cuántos días de estar listo se sugiere mandar un recordatorio (nunca se manda solo) */
  reminderDays: z.coerce
    .number({ invalid_type_error: 'Los días del recordatorio deben ser un número' })
    .int('Los días del recordatorio deben ser un número entero')
    .min(1, 'El recordatorio debe ser de 1 día o más')
    .max(365, 'Máximo 365 días para el recordatorio')
})

export type AppSettings = z.infer<typeof settingsSchema>

export const DEFAULT_SETTINGS: AppSettings = {
  businessName: 'Electrónica Chentel',
  businessHours: 'Lunes a domingo, 11 AM a 8 PM',
  warrantyDays: 30,
  templateReceived: [
    '[ELECTRONICA CHENTEL]',
    'ID: {folio}',
    'NOMBRE: {nombre}',
    '{aparatos}',
    'NOTAS: {notas}',
    'ANTICIPO: {anticipo}',
    'Gracias por dejar tu equipo con nosotros!',
    'Trabajaremos para notificarte lo antes posible :)'
  ].join('\n'),
  templateReady: [
    '[ELECTRONICA CHENTEL]',
    'ID: {folio}',
    'Ya puedes pasar a recoger:',
    '{listos}',
    'TOTAL: {total}',
    'ANTICIPO: {anticipo}',
    'RESTA: {resta}',
    'Te esperamos!',
    'Horario: {horario}.'
  ].join('\n'),
  templateUnrepaired: [
    '[ELECTRONICA CHENTEL]',
    'ID: {folio}',
    'Revisamos tu equipo y no tuvo arreglo:',
    '{sin_arreglo}',
    'TOTAL: {total}',
    'ANTICIPO: {anticipo}',
    'RESTA: {resta}',
    'Puedes pasar por él.',
    'Horario: {horario}.'
  ].join('\n'),
  templateDeclined: [
    '[ELECTRONICA CHENTEL]',
    'ID: {folio}',
    'Tu equipo te espera sin reparar, como quedamos:',
    '{sin_arreglo}',
    'TOTAL: {total}',
    'ANTICIPO: {anticipo}',
    'RESTA: {resta}',
    'Puedes pasar por él.',
    'Horario: {horario}.'
  ].join('\n'),
  templateDelivered: [
    '[ELECTRONICA CHENTEL]',
    'ID: {folio}',
    '{entregados}',
    'Gracias por confiar en nosotros!'
  ].join('\n'),
  templateReminder: [
    '[ELECTRONICA CHENTEL]',
    'ID: {folio}',
    'Hola {nombre}, te recordamos que tu equipo te espera en el taller desde el {listo_desde}:',
    '{listos}',
    'TOTAL: {total}',
    'ANTICIPO: {anticipo}',
    'RESTA: {resta}',
    'Te esperamos!',
    'Horario: {horario}.'
  ].join('\n'),
  reminderDays: 7
}

const KEYS = Object.keys(DEFAULT_SETTINGS) as Array<keyof AppSettings>

/**
 * Plantillas de fábrica de versiones anteriores. Si alguien guardó la pantalla de
 * Mensajes sin cambiarlas, quedaron en la base tal cual: se cambian por las nuevas
 * (las que sí se editaron se respetan).
 */
const OLD_DEFAULTS: Partial<Record<keyof AppSettings, string[]>> = {
  templateReceived: [
    // 1.0.2 (sin la línea del anticipo)
    [
      '[ELECTRONICA CHENTEL]',
      'ID: {folio}',
      'NOMBRE: {nombre}',
      '{aparatos}',
      'NOTAS: {notas}',
      'Gracias por dejar tu equipo con nosotros!',
      'Trabajaremos para notificarte lo antes posible :)'
    ].join('\n'),
    [
      '[ELECTRONICA CHENTEL]',
      'ID: {folio}',
      'NOMBRE: {nombre}',
      'APARATO: {aparato}',
      'FALLA: {falla}',
      'NOTAS: {notas}',
      'Gracias por dejar tu equipo con nosotros!',
      'Trabajaremos para notificarte lo antes posible :)'
    ].join('\n')
  ],
  templateReady: [
    // 1.0.2 (sin anticipo ni resta)
    [
      '[ELECTRONICA CHENTEL]',
      'ID: {folio}',
      'Ya puedes pasar a recoger:',
      '{listos}',
      'TOTAL: {total}',
      'Te esperamos!',
      'Horario: {horario}.'
    ].join('\n'),
    [
      'Tu {aparato} con falla: "{falla}" ya está listo para su recolección.',
      'Trabajo realizado: {trabajo}',
      'Costo: {costo}',
      'Te esperamos!',
      'Horario: {horario}.'
    ].join('\n')
  ],
  templateDelivered: ['Tu {aparato} fue entregado. Gracias por confiar en nosotros!']
}

export async function getSettings(): Promise<AppSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: KEYS } } })
  const stored: Record<string, unknown> = {}
  for (const r of rows) {
    try {
      stored[r.key] = JSON.parse(r.value)
    } catch {
      // valor dañado: se usa el de fábrica
    }
  }
  for (const [key, olds] of Object.entries(OLD_DEFAULTS)) {
    if (olds?.includes(String(stored[key] ?? '').trim())) delete stored[key]
  }
  const merged = { ...DEFAULT_SETTINGS, ...stored }
  const parsed = settingsSchema.safeParse(merged)
  return parsed.success ? parsed.data : DEFAULT_SETTINGS
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings()
  const next = settingsSchema.parse({ ...current, ...patch })
  await prisma.$transaction(
    KEYS.filter((k) => patch[k] !== undefined).map((key) =>
      prisma.setting.upsert({
        where: { key },
        create: { key, value: JSON.stringify(next[key]) },
        update: { value: JSON.stringify(next[key]) }
      })
    )
  )
  return next
}

/** Valor interno (no visible en pantalla), por ejemplo el PIN cifrado. */
export async function getInternal<T>(key: string): Promise<T | null> {
  const row = await prisma.setting.findUnique({ where: { key: `internal.${key}` } })
  if (!row) return null
  try {
    return JSON.parse(row.value) as T
  } catch {
    return null
  }
}

export async function setInternal(key: string, value: unknown): Promise<void> {
  const k = `internal.${key}`
  await prisma.setting.upsert({
    where: { key: k },
    create: { key: k, value: JSON.stringify(value) },
    update: { value: JSON.stringify(value) }
  })
}

/**
 * Variables de las plantillas: {folio} {nombre} {aparato} {falla} {aparatos}
 * {listos} {sin_arreglo} {entregados} {notas} {trabajo} {costo} {total} {horario} {taller}. {aparatos} es la
 * lista "APARATO: … / FALLA: …" de los aparatos (al recibir); {listos} lo mismo con
 * TRABAJO y COSTO, un bloque por aparato (al avisar que está listo); {sin_arreglo}, con
 * REVISIÓN (lo que se regresa sin reparar). {total} solo
 * sale con varios aparatos. {entregados}: "Tu … fue entregado." con un aparato,
 * "Se entregaron tus N equipos." si se llevan todos, o un renglón por aparato.
 *
 * Llena una plantilla de mensaje. Las líneas cuyos datos quedan vacíos se quitan
 * (por ejemplo "Costo: {costo}" si todavía no hay costo).
 */
export function renderTemplate(
  template: string,
  vars: Record<string, string | null | undefined>
): string {
  const lines = template.split('\n')
  const out: string[] = []
  for (const line of lines) {
    const names = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
    const values = names.map((n) => (vars[n] ?? '').toString().trim())
    if (names.length > 0 && values.every((v) => !v)) continue
    out.push(line.replace(/\{(\w+)\}/g, (_, n: string) => (vars[n] ?? '').toString().trim()))
  }
  return out.join('\n').trim()
}
