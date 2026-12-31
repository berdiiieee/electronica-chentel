/**
 * Saber si un teléfono tiene WhatsApp, sin equivocarse (separado de la conexión para poder
 * probarlo). Antes salía "no tiene WhatsApp" en números que sí tenían, porque los de México solo
 * se buscaban como 521… y porque no recibir respuesta se tomaba como un "no".
 */

export type PhoneCountry = 'mx' | 'us'

/** Lo que contesta WhatsApp de cada número (undefined: no contestó) */
export type NumberLookup = (
  numbers: string[]
) => Promise<{ jid: string; exists: boolean }[] | undefined>

export type NumberResult =
  | { result: 'exists'; jid: string }
  /** WhatsApp dijo que no. `otherCountry`: ahí sí existe, pero puede ser de otra persona */
  | { result: 'missing'; otherCountry: PhoneCountry | null }
  /** No contestó o contestó a medias: hay que volver a preguntar */
  | { result: 'unknown' }

/**
 * Cómo puede estar registrado: los celulares de México están unos con 52 y otros, los de antes,
 * con 521.
 */
export function numberForms(phone: string, country: PhoneCountry): string[] {
  const local = phone.replace(/\D/g, '').slice(-10)
  return country === 'us' ? [`1${local}`] : [`52${local}`, `521${local}`]
}

async function ask(
  lookup: NumberLookup,
  phone: string,
  country: PhoneCountry
): Promise<NumberResult> {
  let rows: { jid: string; exists: boolean }[] | undefined
  try {
    rows = await lookup(numberForms(phone, country))
  } catch {
    return { result: 'unknown' }
  }
  const found = rows?.find((r) => r.exists)
  if (found) return { result: 'exists', jid: found.jid }
  // Una lista vacía no es un "no": no dijo nada del número
  return rows?.length ? { result: 'missing', otherCountry: null } : { result: 'unknown' }
}

/** Solo dice "no tiene" si WhatsApp lo confirma dos veces. */
export async function resolveNumber(
  lookup: NumberLookup,
  phone: string,
  country: PhoneCountry,
  pause: () => Promise<void> = async () => undefined
): Promise<NumberResult> {
  const first = await ask(lookup, phone, country)
  if (first.result !== 'missing') return first
  await pause()
  const second = await ask(lookup, phone, country)
  if (second.result !== 'missing') return second
  const other: PhoneCountry = country === 'us' ? 'mx' : 'us'
  const elsewhere = await ask(lookup, phone, other)
  return { result: 'missing', otherCountry: elsewhere.result === 'exists' ? other : null }
}

/** El país de un número, como se dice en los avisos */
export const COUNTRY_NAME: Record<PhoneCountry, string> = {
  mx: 'México (+52)',
  us: 'Estados Unidos (+1)'
}
