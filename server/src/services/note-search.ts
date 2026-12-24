import type { Prisma } from '@prisma/client'
import { parseNoteCode } from '../lib/note-status'
import { isNumber, normalizeText, queryWords } from '../lib/text'

/**
 * Notas que tienen todo lo escrito, en cualquier orden, igual que al buscar clientes: cada
 * palabra en los datos de sus aparatos, en su ID, en el nombre del cliente o en sus teléfonos.
 * Así "martínez angel" encuentra las de "Ángel Eduardo Martínez" y "laptop angel 4567" la
 * laptop del que tiene ese teléfono.
 */
export function noteWhere(query: string): Prisma.ServiceNoteWhereInput {
  const byCode = codeWhere(query)
  if (byCode) return byCode
  const words = queryWords(query)
  return { AND: words.map((word) => wordWhere(word, words.length === 1)) }
}

/** "ID 1012", "1012-B" o "1012 b" es el ID de una nota, no un pedazo de teléfono */
function codeWhere(query: string): Prisma.ServiceNoteWhereInput | null {
  const code = parseNoteCode(query)
  const typed = normalizeText(query)
  if (!code || !(code.letter || typed.startsWith('id'))) return null
  return {
    OR: [
      {
        ticketSeq: code.seq,
        ...(code.letter && { items: { some: { letter: code.letter } } })
      },
      // Lo que todavía se está escribiendo ("id 10"), o un modelo que parece ID ("iPhone 5s")
      { searchText: { contains: typed.replace(/^id\s*-?\s*/, 'id-') } },
      { client: { searchText: { contains: typed } } }
    ]
  }
}

function wordWhere(word: string, alone: boolean): Prisma.ServiceNoteWhereInput {
  // "iphone 8" busca un modelo: el 8 que trae el ID de casi cualquier nota no cuenta
  if (isNumber(word) && word.length < 3 && !alone) {
    return {
      OR: [
        { searchText: { contains: ` ${word}` } },
        { client: { searchText: { contains: word } } },
        // "tele 32" también es la UN32J4000
        ...(word.length === 2 ? [{ items: { some: { model: { contains: word } } } }] : [])
      ]
    }
  }
  return {
    OR: [
      { searchText: { contains: word } },
      { client: { searchText: { contains: word } } },
      ...(isNumber(word) && word.length >= 3
        ? [
            { contactPhone: { contains: word } },
            { client: { phone: { contains: word } } },
            { client: { phones: { some: { phone: { contains: word } } } } }
          ]
        : [])
    ]
  }
}
