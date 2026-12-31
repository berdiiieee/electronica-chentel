import type { Client } from '@prisma/client'
import type { Tx } from '../lib/prisma'
import { mergeNames, NO_NAME, noteName } from '../lib/client-names'
import { buildSearchText } from '../lib/text'
import { setMainPhone } from './client-phones'

/**
 * La misma persona en dos fichas: todo lo de `other` pasa a `keep` y su ficha desaparece. No se
 * puede deshacer. Cada nota sigue diciendo el nombre y el número con los que se hizo.
 */
export async function mergeClients(tx: Tx, keep: Client, other: Client): Promise<void> {
  // Del programa anterior llegaron fichas sin nombre: se queda el que sí lo tiene
  const name = keep.name === NO_NAME ? other.name : keep.name
  const otherNames = mergeNames(name, keep.otherNames, [
    keep.name,
    other.name,
    ...(other.otherNames ?? '').split('\n')
  ])

  const written = noteName(other.name, name)
  if (written && written !== NO_NAME)
    await tx.serviceNote.updateMany({
      where: { clientId: other.id, clientName: null },
      data: { clientName: written }
    })
  // Vacío quería decir "el principal de su ficha", que ya no va a ser el mismo
  if (other.phone)
    await tx.serviceNote.updateMany({
      where: { clientId: other.id, contactPhone: null },
      data: { contactPhone: other.phone, contactCountry: other.phoneCountry }
    })
  await tx.serviceNote.updateMany({ where: { clientId: other.id }, data: { clientId: keep.id } })

  await tx.clientPhone.updateMany({ where: { clientId: other.id }, data: { clientId: keep.id } })
  await tx.client.delete({ where: { id: other.id } })
  if (other.phone) {
    await tx.clientPhone.create({
      data: { clientId: keep.id, phone: other.phone, phoneCountry: other.phoneCountry }
    })
    if (!keep.phone) await setMainPhone(tx, keep, other.phone)
  }

  await tx.client.update({
    where: { id: keep.id },
    data: {
      name,
      otherNames,
      email: keep.email ?? other.email,
      address: keep.address ?? other.address,
      notes: [keep.notes, other.notes].filter(Boolean).join('\n') || null,
      searchText: buildSearchText(name, otherNames)
    }
  })
}
