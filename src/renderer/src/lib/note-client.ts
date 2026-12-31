import { normalizeText } from './format'
import { isNumber, matchRank, queryWords, searchWords } from './match'
import { editPhone, looksLikePhone, PHONE_LENGTH } from './phone'
import type { ClientSearchResult } from '@/types'

/**
 * De quién es la nota: el nombre y el teléfono que se escriben, y el cliente registrado si se
 * eligió uno. Aquí solo están las reglas (sin pantalla, para poder probarlas); los campos están
 * en components/notes/ClientFields.tsx.
 */

export type ClientRecord = Pick<ClientSearchResult, 'id' | 'name' | 'phone'> &
  Partial<Pick<ClientSearchResult, 'phoneCountry' | 'phones' | 'otherNames' | 'serviceNotes'>>

export interface Phone {
  phone: string
  isUS: boolean
}

export interface NoteClient {
  name: string
  /** Solo los dígitos */
  phone: string
  isUS: boolean
  /** "No tiene teléfono": se guarda sin él y no se le manda WhatsApp */
  noPhone: boolean
  /** Cliente registrado que se eligió */
  client: ClientRecord | null
  /** El teléfono lo puso el programa al elegir al cliente: si lo cambian, se quita con él */
  phoneFilled: boolean
  /**
   * Al cliente lo puso el programa por su teléfono: lo que decía el nombre antes. Si se corrige el
   * número ya no es él. null: lo eligió la persona, y otro número es un número nuevo suyo.
   */
  nameBefore: string | null
  /** Último teléfono completo que se revisó, y el cliente que ya lo tiene (null: nadie) */
  checked: { phone: string; owner: ClientRecord | null } | null
  /** Lo que había antes de tocar el nombre del cliente elegido, por si fue sin querer */
  undo: NoteClient | null
}

export const EMPTY_CLIENT: NoteClient = {
  name: '',
  phone: '',
  isUS: false,
  noPhone: false,
  client: null,
  phoneFilled: false,
  nameBefore: null,
  checked: null,
  undo: null
}

/** Del programa anterior llegaron clientes sin nombre: el que se escriba se guarda en su ficha */
const NO_NAME = 'Sin nombre'
export const hasName = (client: { name: string }): boolean => client.name !== NO_NAME

/** Sin contar acentos ni mayúsculas */
export const sameName = (a: string, b: string): boolean => normalizeText(a) === normalizeText(b)

/** Todos los números del cliente: primero el principal. */
export function clientPhones(client: ClientRecord): Phone[] {
  const main = client.phone ? [{ phone: client.phone, isUS: client.phoneCountry === 'us' }] : []
  const others = (client.phones ?? []).map((p) => ({
    phone: p.phone,
    isUS: p.phoneCountry === 'us'
  }))
  return [...main, ...others]
}

const hasPhone = (client: ClientRecord, phone: string): boolean =>
  clientPhones(client).some((p) => p.phone === phone)

/** Al que se le avisó la última vez */
export const lastPhone = (client: ClientRecord): string | null =>
  client.serviceNotes?.[0]?.contactPhone ?? null

/**
 * El número que se pone al elegir a ese cliente (y el que se ve en la lista): el que coincide con
 * lo buscado; si no se buscó por número, el último que se usó o el principal.
 */
export function phoneFor(client: ClientRecord, query = ''): Phone | null {
  const phones = clientPhones(client)
  const numbers = queryWords(query).filter((w) => isNumber(w) && w.length >= 3)
  const found =
    numbers.length > 0 ? phones.find((p) => numbers.every((n) => p.phone.includes(n))) : undefined
  return found ?? phones.find((p) => p.phone === lastPhone(client)) ?? phones[0] ?? null
}

/** Si tiene todo lo escrito, en sus nombres o en sus números (como busca el servidor) */
export function matchesClient(client: ClientRecord, query: string): boolean {
  const all = [client.name, client.otherNames, ...clientPhones(client).map((p) => p.phone)]
  return matchRank(all.join(' '), queryWords(query)) !== null
}

export const phoneComplete = (s: NoteClient): boolean => s.phone.length === PHONE_LENGTH
/** Ya se sabe su teléfono, o que no tiene */
export const phoneSettled = (s: NoteClient): boolean => s.noPhone || phoneComplete(s)
export const clientReady = (s: NoteClient): boolean => s.name.trim() !== '' && phoneSettled(s)

/** El teléfono escrito es uno de los del cliente elegido */
export const isTheirPhone = (s: NoteClient): boolean => !!s.client && hasPhone(s.client, s.phone)

/** Falta preguntar si ese teléfono ya es de alguien */
export const needsCheck = (s: NoteClient): boolean =>
  phoneComplete(s) && !isTheirPhone(s) && s.checked?.phone !== s.phone

/** Otro cliente que ya tiene el teléfono escrito, o null */
export function phoneOwner(s: NoteClient): ClientRecord | null {
  if (!phoneComplete(s) || isTheirPhone(s) || s.checked?.phone !== s.phone) return null
  return s.checked.owner?.id === s.client?.id ? null : s.checked.owner
}

/** Lo escrito en el nombre, si no era para buscar ("8671234" o "sin nom") */
const typedName = (s: NoteClient): string =>
  looksLikePhone(s.name) || matchRank(NO_NAME, searchWords(s.name)) !== null ? '' : s.name

/** Elegir a un cliente registrado. `query` es con lo que se le encontró. */
export function chooseClient(s: NoteClient, client: ClientRecord, query = ''): NoteClient {
  const chosen = {
    ...s,
    client,
    name: hasName(client) ? client.name : typedName(s),
    nameBefore: null,
    undo: null
  }
  const owner = phoneOwner(s)
  // Un teléfono completo escrito a mano es el que acaban de dar: se queda (y se le agrega). Si
  // es de otro cliente no: quizá se tecleó mal, y los avisos le llegarían a él
  if (phoneComplete(s) && !s.phoneFilled && (!owner || owner.id === client.id)) {
    const own = clientPhones(client).find((p) => p.phone === s.phone)
    return { ...chosen, isUS: own?.isUS ?? s.isUS }
  }
  const pick = phoneFor(client, query)
  return {
    ...chosen,
    phone: pick?.phone ?? '',
    isUS: !!pick?.isUS,
    noPhone: !pick,
    phoneFilled: true
  }
}

/** Elegir otro de los números del cliente */
export const choosePhone = (s: NoteClient, phone: Phone): NoteClient => ({
  ...s,
  ...phone,
  noPhone: false,
  phoneFilled: true,
  nameBefore: null
})

/**
 * Escribir en el nombre. Con un cliente ya elegido es cambiar de cliente: también se quita su
 * teléfono, para no avisarle a él por el equipo de otro (si lo escribieron a mano se queda).
 */
export function typeName(s: NoteClient, name: string): NoteClient {
  const { client, undo } = s
  if (client && hasName(client)) {
    if (sameName(name, client.name)) return { ...s, name }
    if (s.phoneFilled) return { ...EMPTY_CLIENT, name, undo: { ...s, undo: null } }
    // El teléfono que se queda sigue siendo de él
    const checked = isTheirPhone(s) ? { phone: s.phone, owner: client } : s.checked
    return { ...s, name, client: null, nameBefore: null, checked, undo: { ...s, undo: null } }
  }
  if (undo && name === undo.name && (s.phone === '' || s.phone === undo.phone)) return undo
  const owner = client ? null : phoneOwner(s)
  if (owner && sameName(name, owner.name)) return chooseClient(s, owner)
  return { ...s, name }
}

/**
 * Escribir en el teléfono. Con un cliente que eligió la persona, es otro número suyo; si lo puso el
 * programa por su teléfono, se está corrigiendo el número y todavía no se sabe de quién es.
 */
export function typePhone(s: NoteClient, phone: string, country?: 'mx' | 'us'): NoteClient {
  if (s.client && s.nameBefore !== null && phone !== s.phone) {
    const name = hasName(s.client) ? s.nameBefore : s.name
    return typePhone({ ...s, client: null, name, nameBefore: null }, phone, country)
  }
  const own = s.client && clientPhones(s.client).find((p) => p.phone === phone)
  const isUS = own ? own.isUS : country ? country === 'us' : phone !== '' && s.isUS
  // Al escribirlo ya tiene; borrar lo que había no quiere decir que no tenga
  return { ...s, phone, isUS, noPhone: false, phoneFilled: false, undo: null }
}

/** Casilla "No tiene teléfono". No se puede en quien ya tiene uno guardado: ese se elige. */
export const canHaveNoPhone = (s: NoteClient): boolean =>
  !s.client || clientPhones(s.client).length === 0

export const setNoPhone = (s: NoteClient, noPhone: boolean): NoteClient =>
  noPhone
    ? { ...s, noPhone, phone: '', isUS: false, phoneFilled: false, checked: null, undo: null }
    : { ...s, noPhone }

/** Escribieron el teléfono en el nombre, como en el buscador de antes: se pasa a su campo */
export function phoneFromName(s: NoteClient): NoteClient {
  if (s.client || s.phone !== '' || !looksLikePhone(s.name)) return s
  const { digits, country } = editPhone('', s.name, s.name.length)
  return typePhone({ ...s, name: '' }, digits, country)
}

/**
 * Ya se sabe de quién es el teléfono. Si no han escrito otro nombre es él: se elige solo. Con
 * otro nombre puede ser alguien que dio el teléfono de un familiar, y eso lo decide la persona.
 */
export function phoneChecked(s: NoteClient, phone: string, owner: ClientRecord | null): NoteClient {
  const next = { ...s, checked: { phone, owner } }
  if (!owner || s.client || s.phone !== phone) return next
  const isTheOwner = isPartOf(s.name, owner.name) || !hasName(owner)
  return isTheOwner ? { ...chooseClient(next, owner), nameBefore: s.name } : next
}

/** "maría" es parte de "María Pérez Ruiz"; "mar" no: solo cuentan palabras completas */
function isPartOf(typed: string, name: string): boolean {
  const rank = matchRank(name, searchWords(typed))
  return rank !== null && rank <= 2
}

/** Lo que falta para poder guardar, o null */
export function missingClient(s: NoteClient): string | null {
  const noName = s.name.trim() === ''
  if (s.noPhone) return noName ? 'nombre del cliente' : null
  if (noName && s.phone === '') return 'nombre y teléfono del cliente'
  if (noName) return 'nombre del cliente'
  if (s.phone === '') return 'teléfono del cliente'
  return phoneComplete(s) ? null : 'el teléfono completo'
}

/** Lo que se manda al guardar la nota (ver createSchema en el servidor) */
export function clientPayload(s: NoteClient): Record<string, unknown> {
  const name = s.name.trim()
  const country = s.isUS ? 'us' : 'mx'
  if (s.noPhone)
    return s.client ? { clientId: s.client.id, clientName: name } : { newClient: { name } }
  const contact = { contactPhone: s.phone, contactCountry: country }
  const owner = phoneOwner(s)
  // El teléfono es de otro cliente y ya se avisó en la pantalla
  if (s.client)
    return { clientId: s.client.id, clientName: name, ...contact, contactShared: !!owner }
  if (owner) return { clientId: owner.id, clientName: name, ...contact }
  return { newClient: { name, phone: s.phone, phoneCountry: country } }
}
