import { z } from 'zod'
import { optionalMoney, optionalText, requiredText } from './validate'

/**
 * Etiquetas de la sección "Etiquetas" (precio, laptop / PC, hotspot, ID a mano y texto
 * libre). Lo usan main (para dibujarlas) y el servidor (para guardar las últimas).
 *
 * Casi todo es opcional (decisión del usuario, 23 dic 2026): solo se pide lo que hace
 * falta para que la etiqueta diga algo.
 */
export const LABEL_KINDS = ['price', 'laptop', 'hotspot', 'id', 'text'] as const
export type LabelKind = (typeof LABEL_KINDS)[number]

const MAX_TEXT_LINES = 3

const priceSchema = z.object({
  kind: z.literal('price'),
  price: optionalMoney
})

const laptopSchema = z.object({
  kind: z.literal('laptop'),
  model: optionalText(60),
  cpu: optionalText(40),
  ram: optionalText(30),
  storage: optionalText(30),
  os: optionalText(30),
  price: optionalMoney
})

const hotspotSchema = z.object({
  kind: z.literal('hotspot'),
  number: optionalText(30),
  // Un nombre de red tiene máximo 32 caracteres, y una contraseña WPA, 63
  network: optionalText(32),
  password: optionalText(63)
})

/** Si solo se escribe el número, es el de una nota: "1012" → "ID-1012", "1012-a" → "ID-1012-A" */
export function idCode(v: string): string {
  return /^\d+(-?[a-z])?$/i.test(v) ? `ID-${v.toUpperCase().replace(/^(\d+)([A-Z])$/, '$1-$2')}` : v
}

const idSchema = z.object({
  kind: z.literal('id'),
  code: requiredText('Escribe el ID', 20).transform(idCode),
  phone: optionalText(20),
  clientName: optionalText(80),
  device: optionalText(80),
  defect: optionalText(200),
  /** "2026-12-23" */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha no es válida')
    .nullish()
    .or(z.literal(''))
    .transform((v) => v || null)
})

const textSchema = z.object({
  kind: z.literal('text'),
  text: requiredText('Escribe el texto de la etiqueta', 120).refine(
    (v) => v.split('\n').length <= MAX_TEXT_LINES,
    `Máximo ${MAX_TEXT_LINES} renglones`
  )
})

export const labelSchema = z
  .discriminatedUnion('kind', [priceSchema, laptopSchema, hotspotSchema, idSchema, textSchema], {
    errorMap: (issue, ctx) =>
      issue.code === z.ZodIssueCode.invalid_union_discriminator
        ? { message: 'Tipo de etiqueta inválido' }
        : { message: ctx.defaultError }
  })
  .superRefine((label, ctx) => {
    const fail = (message: string): void => ctx.addIssue({ code: z.ZodIssueCode.custom, message })
    if (label.kind === 'price' && !label.price) fail('Escribe el precio')
    if (label.kind === 'laptop' && !Object.entries(label).some(([k, v]) => k !== 'kind' && v))
      fail('Escribe al menos un dato')
    if (label.kind === 'hotspot' && !label.number && !label.network && !label.password)
      fail('Escribe al menos un dato')
  })

/** Una etiqueta ya revisada: textos recortados y lo vacío en null */
export type LabelData = z.output<typeof labelSchema>
