import type { Client } from '@prisma/client'
import type { Tx } from '../lib/prisma'
import { mergeNames, NO_NAME, noteName } from '../lib/client-names'
import { buildSearchText } from '../lib/text'
import { audit } from './audit'
import {
  ensureClientPhone,
  phoneOwner,
  phoneTakenError,
  setMainPhone,
  setPhoneCountry,
  type PhoneCountry
} from './client-phones'

/** De quién es una nota nueva: su ficha, a qué número se le avisa y con qué nombre queda. */

interface NewClient {
  name: string
  /** Vacío: no tiene teléfono */
  phone?: string | null
  phoneCountry: PhoneCountry
}

/**
 * Registra al cliente de una nota nueva. Si su teléfono es de otro cliente, error 409: la
 * pantalla dice de quién es y deja elegir.
 */
export async function registerClient(
  tx: Tx,
  { phone, ...rest }: NewClient,
  device: string
): Promise<Client> {
  // Sin teléfono no hay con qué saber si ya estaba: es una ficha nueva
  if (!phone)
    return tx.client.create({ data: { name: rest.name, searchText: buildSearchText(rest.name) } })
  const data = { ...rest, phone }
  const owner = await phoneOwner(tx, data.phone)
  if (owner && !owner.deletedAt) throw phoneTakenError(owner)

  const deleted = owner && (await tx.client.findUnique({ where: { phone: data.phone } }))
  if (deleted) return reuseDeleted(tx, deleted, data, device)
  // Era uno de los otros números de un cliente borrado: deja de ser suyo
  if (owner) await tx.clientPhone.delete({ where: { phone: data.phone } })
  return tx.client.create({ data: { ...data, searchText: buildSearchText(data.name) } })
}

/**
 * El teléfono es de un cliente que está en la Papelera. No puede haber dos fichas con el mismo,
 * así que se recupera esa con el nombre nuevo (y conserva el de antes como otro nombre).
 */
async function reuseDeleted(
  tx: Tx,
  deleted: Client,
  data: NewClient & { phone: string },
  device: string
): Promise<Client> {
  const before = noteName(deleted.name, data.name)
  // Si es la misma persona, su nombre se queda como estaba escrito (con sus acentos)
  const name = before ? data.name : deleted.name
  const otherNames = mergeNames(name, deleted.otherNames, before ? [before] : [])
  // Sus notas borradas siguen diciendo el nombre que tenían, por si se recuperan
  if (before)
    await tx.serviceNote.updateMany({
      where: { clientId: deleted.id, clientName: null },
      data: { clientName: before }
    })
  await audit(
    {
      action: 'restore',
      entity: 'client',
      entityId: deleted.id,
      summary: before
        ? `${name} (se recuperó la ficha de ${before}, que tenía su teléfono)`
        : `${name} (se recuperó al registrar su teléfono de nuevo)`,
      device
    },
    tx
  )
  return tx.client.update({
    where: { id: deleted.id },
    data: {
      ...data,
      name,
      otherNames,
      searchText: buildSearchText(name, otherNames),
      deletedAt: null,
      deletedBy: null
    }
  })
}

/**
 * A qué número se avisa en una nota: el elegido o, si no se dice, el principal. Uno nuevo se le
 * agrega al cliente. Uno de otro cliente da error 409, a menos que ya se haya avisado
 * (`contactShared`): entonces se usa solo en esta nota y sigue siendo del otro.
 */
export async function noteContact(
  tx: Tx,
  client: { id: string; phone: string | null; phoneCountry: string },
  choice: { contactPhone?: string; contactCountry?: PhoneCountry; contactShared: boolean }
): Promise<{ phone: string | null; country: string }> {
  const phone = choice.contactPhone
  if (!phone) return { phone: client.phone, country: client.phoneCountry }
  const country = choice.contactCountry ?? 'mx'
  const owner = await phoneOwner(tx, phone)
  // Es suyo y se corrigió de qué país es: antes se ignoraba y los avisos no llegaban
  if (owner?.id === client.id && choice.contactCountry) await setPhoneCountry(tx, phone, country)
  const someoneElses = !!owner && owner.id !== client.id
  // Si el otro está en la Papelera no hay a quién avisarle que se comparte
  if (!(someoneElses && (choice.contactShared || owner.deletedAt))) {
    const added = await ensureClientPhone(tx, client, phone, country)
    // No tenía, o el principal venía incompleto del programa anterior: el nuevo toma su lugar
    if (added && (client.phone?.length ?? 0) < phone.length) await setMainPhone(tx, client, phone)
  }
  const saved =
    (await tx.clientPhone.findUnique({ where: { phone } })) ??
    (await tx.client.findUnique({ where: { phone } }))
  return { phone, country: saved?.phoneCountry ?? country }
}

/**
 * El nombre con el que queda la nota si no es el de la ficha, o null. También se agrega a los
 * otros nombres de la ficha, para encontrarla por cualquiera de los dos.
 */
export async function nameOnNote(
  tx: Tx,
  client: { id: string; name: string; otherNames: string | null },
  typed: string | null
): Promise<string | null> {
  const name = noteName(typed, client.name)
  if (!name) return null
  // La ficha llegó sin nombre del programa anterior: el que se escribió pasa a ser el suyo
  if (client.name === NO_NAME) {
    await tx.client.update({
      where: { id: client.id },
      data: { name, searchText: buildSearchText(name, client.otherNames) }
    })
    return null
  }
  const otherNames = mergeNames(client.name, client.otherNames, [name])
  if (otherNames !== client.otherNames)
    await tx.client.update({
      where: { id: client.id },
      data: { otherNames, searchText: buildSearchText(client.name, otherNames) }
    })
  return name
}
