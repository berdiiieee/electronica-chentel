import type { Tx } from '../lib/prisma'
import { conflict } from '../lib/errors'

/**
 * Teléfonos de un cliente: el principal está en clients.phone y los demás en
 * client_phones. Un número es de un solo cliente (en cualquiera de las dos tablas).
 */

export type PhoneCountry = 'mx' | 'us'

export interface PhoneOwner {
  id: string
  name: string
  deletedAt: Date | null
}

/** De quién es este número (como principal o como otro número), o null. */
export async function phoneOwner(tx: Tx, phone: string): Promise<PhoneOwner | null> {
  const main = await tx.client.findUnique({
    where: { phone },
    select: { id: true, name: true, deletedAt: true }
  })
  if (main) return main
  const extra = await tx.clientPhone.findUnique({
    where: { phone },
    select: { client: { select: { id: true, name: true, deletedAt: true } } }
  })
  return extra?.client ?? null
}

/** Mapa número → id del cliente, buscando en las dos tablas. */
export async function clientIdsByPhone(tx: Tx, phones: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (phones.length === 0) return map
  for (const c of await tx.client.findMany({
    where: { phone: { in: phones } },
    select: { id: true, phone: true }
  }))
    if (c.phone) map.set(c.phone, c.id)
  for (const p of await tx.clientPhone.findMany({
    where: { phone: { in: phones } },
    select: { phone: true, clientId: true }
  }))
    if (!map.has(p.phone)) map.set(p.phone, p.clientId)
  return map
}

export function phoneTakenError(owner: PhoneOwner): Error {
  return conflict(
    owner.deletedAt
      ? `Ese teléfono es de ${owner.name}, que está en la Papelera`
      : `Ese teléfono ya es de ${owner.name}`,
    { client: { id: owner.id, name: owner.name } }
  )
}

/**
 * Deja el número entre los del cliente: si ya es suyo no hace nada; si es nuevo
 * lo agrega como "otro número"; si es de otro cliente, error 409.
 * Devuelve true si lo agregó.
 */
export async function ensureClientPhone(
  tx: Tx,
  client: { id: string; phone: string | null },
  phone: string,
  country: PhoneCountry
): Promise<boolean> {
  if (phone === client.phone) return false
  const owner = await phoneOwner(tx, phone)
  if (owner?.id === client.id) return false
  if (owner) throw phoneTakenError(owner)
  await tx.clientPhone.create({ data: { clientId: client.id, phone, phoneCountry: country } })
  return true
}

/** Hace principal uno de los otros números del cliente; el principal de antes queda como otro. */
export async function setMainPhone(
  tx: Tx,
  client: { id: string; phone: string | null; phoneCountry: string },
  phone: string
): Promise<void> {
  const other = await tx.clientPhone.delete({ where: { phone } })
  await tx.client.update({
    where: { id: client.id },
    data: { phone, phoneCountry: other.phoneCountry }
  })
  if (client.phone)
    await tx.clientPhone.create({
      data: { clientId: client.id, phone: client.phone, phoneCountry: client.phoneCountry }
    })
}

/** Corrige de qué país es un número ya guardado, sea el principal o uno de los otros. */
export async function setPhoneCountry(
  tx: Tx,
  phone: string,
  phoneCountry: PhoneCountry
): Promise<void> {
  await tx.client.updateMany({ where: { phone }, data: { phoneCountry } })
  await tx.clientPhone.updateMany({ where: { phone }, data: { phoneCountry } })
}
