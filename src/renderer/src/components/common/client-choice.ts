import type { ClientSearchResult } from '@/types'

/** A qué número se le avisa en esta nota */
export interface ContactChoice {
  phone: string
  isUS: boolean
  /** Lo escribieron en "Otro número" (se le agrega al cliente al guardar) */
  isNew: boolean
  /** Nombre del cliente que ya tiene ese número (si es de otro) */
  takenBy?: string | null
}

export type ClientChoice =
  | { kind: 'existing'; client: ClientSearchResult; contact: ContactChoice }
  | {
      kind: 'new'
      name: string
      phone: string
      isUS: boolean
      /** Nombre del cliente que ya tiene este teléfono (si lo hay) */
      takenBy?: string | null
    }

/** Todos los números del cliente: primero el principal. */
export function clientPhones(c: {
  phone: string | null
  phoneCountry?: 'mx' | 'us'
  phones?: { phone: string; phoneCountry: 'mx' | 'us' }[]
}): { phone: string; isUS: boolean }[] {
  const list = c.phone ? [{ phone: c.phone, isUS: c.phoneCountry === 'us' }] : []
  for (const p of c.phones ?? []) list.push({ phone: p.phone, isUS: p.phoneCountry === 'us' })
  return list
}

/** Cliente elegido, con el número al que se avisó la última vez (o el principal). */
export function existingChoice(client: ClientSearchResult): ClientChoice {
  const phones = clientPhones(client)
  const last = client.serviceNotes?.[0]?.contactPhone
  const pick = phones.find((p) => p.phone === last) ?? phones[0]
  return {
    kind: 'existing',
    client,
    contact: { phone: pick?.phone ?? '', isUS: pick?.isUS ?? false, isNew: !pick }
  }
}
