import { z, type ZodTypeAny } from 'zod'
import { badRequest } from './errors'

/** Valida datos de entrada; si algo está mal lanza un 400 con el primer mensaje. */
export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data ?? {})
  if (!result.success) {
    const issue = result.error.issues[0]
    throw badRequest(issue?.message ?? 'Datos inválidos')
  }
  return result.data
}

/** Texto opcional: recorta, y "" o null quedan como null. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- el tipo lo infiere zod
export const optionalText = (max = 2000) =>
  z
    .string({ invalid_type_error: 'Texto inválido' })
    .max(max, `Máximo ${max} caracteres`)
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim() : null))

/** Texto obligatorio. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- el tipo lo infiere zod
export const requiredText = (message: string, max = 500) =>
  z
    .string({ required_error: message, invalid_type_error: message })
    .trim()
    .min(1, message)
    .max(max, `Máximo ${max} caracteres`)

/** Dinero opcional: acepta número o texto ("350.50"); "" o null quedan como null. */
export const optionalMoney = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v, ctx) => {
    if (v === null || v === undefined || v === '') return null
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''))
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'El monto debe ser un número válido' })
      return z.NEVER
    }
    return Math.round(n * 100) / 100
  })

/** Teléfono de 10 dígitos (acepta espacios o guiones). */
export const phone10 = z
  .string({ required_error: 'El teléfono es obligatorio' })
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => v.length === 10, 'El teléfono debe tener 10 dígitos')

/** Un periodo en la liga: ?from=…&to=… (`to` no se incluye). Sin fechas: desde siempre. */
const isoDate = z
  .string()
  .datetime({ offset: true, message: 'Fecha inválida' })
  .transform((s) => new Date(s))
  .optional()
export const rangeFields = { from: isoDate, to: isoDate }
export const validRange = (q: { from?: Date; to?: Date }): boolean =>
  !q.from || !q.to || q.from < q.to
export const RANGE_ERROR = { message: 'La fecha de inicio debe ser antes de la final' }

export const phoneCountry = z.enum(['mx', 'us']).default('mx')

export const NOTE_STATUSES = [
  'pending',
  'completed',
  'delivered',
  'unrepairable',
  'cancelled',
  'abandoned'
] as const
