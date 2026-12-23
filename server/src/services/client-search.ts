import type { Prisma } from '@prisma/client'
import prisma from '../lib/prisma'
import { matchRank, onlyDigits, searchWords } from '../lib/text'

const LIVE = { deletedAt: null }

/** Todos los números del cliente, en el orden en que se agregaron */
export const phonesSelect = {
  orderBy: { createdAt: 'asc' },
  select: { id: true, phone: true, phoneCountry: true }
} satisfies Prisma.Client$phonesArgs

/** Con sus teléfonos y su última nota: lo que se ve de cada uno al elegir cliente */
export const withLastNote = {
  phones: phonesSelect,
  serviceNotes: {
    where: LIVE,
    take: 1,
    orderBy: { date: 'desc' },
    select: {
      id: true,
      ticketNumber: true,
      date: true,
      contactPhone: true,
      contactCountry: true,
      items: {
        orderBy: { position: 'asc' },
        select: { letter: true, deviceType: true, brand: true, model: true }
      }
    }
  }
} satisfies Prisma.ClientInclude

type ClientWithLastNote = Prisma.ClientGetPayload<{ include: typeof withLastNote }>

const isNumber = (word: string): boolean => /^\d+$/.test(word)

/** Un teléfono escrito con espacios o guiones ("867 123-4567") cuenta como una sola palabra */
function wordsOf(query: string): string[] {
  const digits = onlyDigits(query)
  return digits && /^[\d\s()+.-]+$/.test(query) ? [digits] : searchWords(query)
}

/**
 * Clientes que tienen todo lo escrito, en cualquier orden: cada palabra en su nombre (o en
 * sus otros nombres) y, si es un número de 3 cifras o más, también en sus teléfonos. Así
 * "angel lópez" encuentra a "Ángel Eduardo López" y "angel 4567" al que tiene ese teléfono.
 */
export function clientWhere(query: string): Prisma.ClientWhereInput {
  return {
    ...LIVE,
    AND: wordsOf(query).map((word) => ({
      OR: [
        { searchText: { contains: word } },
        ...(isNumber(word) && word.length >= 3
          ? [{ phone: { contains: word } }, { phones: { some: { phone: { contains: word } } } }]
          : [])
      ]
    }))
  }
}

/**
 * Ordena lo que encontró `clientWhere`: primero los que se llaman así, luego los que solo
 * traen esas letras en medio y al final los que coinciden por otro nombre. Entre iguales,
 * primero quien vino hace menos; quien todavía no tiene notas cuenta desde que se registró
 * (se acaba de dar de alta y es justo a quien se busca).
 */
export function bestFirst<T extends { name: string; createdAt: Date }>(
  query: string,
  clients: T[],
  lastVisit: (client: T) => Date | null | undefined
): T[] {
  const words = wordsOf(query).filter((w) => !isNumber(w))
  return clients
    .map((client) => ({
      client,
      rank: matchRank(client.name, words) ?? Number.MAX_SAFE_INTEGER,
      visit: (lastVisit(client) ?? client.createdAt).getTime()
    }))
    .sort(
      (a, b) =>
        a.rank - b.rank || b.visit - a.visit || a.client.name.localeCompare(b.client.name, 'es-MX')
    )
    .map((x) => x.client)
}

/**
 * Para elegir al cliente en Nueva nota: los primeros `limit` y cuántos coinciden en total (hay
 * nombres que se repiten decenas de veces, y la lista tiene que decir que faltan).
 */
export async function searchClients(
  query: string,
  limit: number
): Promise<{ total: number; clients: ClientWithLastNote[] }> {
  // Una coma sola no es una búsqueda: sin palabras saldrían todos
  if (wordsOf(query).length === 0) return { total: 0, clients: [] }
  const found = await prisma.client.findMany({
    where: clientWhere(query),
    select: {
      id: true,
      name: true,
      createdAt: true,
      serviceNotes: { where: LIVE, take: 1, orderBy: { date: 'desc' }, select: { date: true } }
    }
  })
  const ids = bestFirst(query, found, (c) => c.serviceNotes[0]?.date)
    .slice(0, limit)
    .map((c) => c.id)
  const rows = await prisma.client.findMany({ where: { id: { in: ids } }, include: withLastNote })
  const byId = new Map(rows.map((c) => [c.id, c]))
  return { total: found.length, clients: ids.flatMap((id) => byId.get(id) ?? []) }
}
