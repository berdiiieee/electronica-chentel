import { describe, expect, it } from 'vitest'
import { itemCode, nextLetter, summarizeNoteStatus } from '../src/lib/note-status'

const at = new Date()

describe('estado calculado de la nota', () => {
  const cases: Array<[string, Array<{ status: string; deliveredAt?: Date | null }>, string]> = [
    ['uno en taller', [{ status: 'pending' }], 'pending'],
    ['uno listo', [{ status: 'completed' }], 'completed'],
    ['uno entregado', [{ status: 'delivered', deliveredAt: at }], 'delivered'],
    ['uno cancelado', [{ status: 'cancelled' }], 'cancelled'],
    ['sin arreglo, no devuelto', [{ status: 'unrepairable' }], 'completed'],
    ['sin arreglo, devuelto', [{ status: 'unrepairable', deliveredAt: at }], 'delivered'],
    ['listo + en taller', [{ status: 'completed' }, { status: 'pending' }], 'pending'],
    [
      'entregado + en taller',
      [{ status: 'delivered', deliveredAt: at }, { status: 'pending' }],
      'pending'
    ],
    [
      'entregado + listo',
      [{ status: 'delivered', deliveredAt: at }, { status: 'completed' }],
      'completed'
    ],
    [
      'entregado + cancelado',
      [{ status: 'delivered', deliveredAt: at }, { status: 'cancelled' }],
      'delivered'
    ],
    ['dos cancelados', [{ status: 'cancelled' }, { status: 'cancelled' }], 'cancelled'],
    [
      'cancelado + sin arreglo sin devolver',
      [{ status: 'cancelled' }, { status: 'unrepairable' }],
      'completed'
    ]
  ]
  for (const [name, items, expected] of cases) {
    it(name, () => expect(summarizeNoteStatus(items)).toBe(expected))
  }
})

describe('letras y códigos', () => {
  it('siguiente letra libre', () => {
    expect(nextLetter([])).toBe('A')
    expect(nextLetter(['A', 'B'])).toBe('C')
    expect(nextLetter(['A', 'C'])).toBe('B')
  })
  it('con un solo aparato no se muestra la letra', () => {
    expect(itemCode({ ticketNumber: 'ID-1012', lettered: false }, { letter: 'A' })).toBe('ID-1012')
    expect(itemCode({ ticketNumber: 'ID-1012', lettered: true }, { letter: 'B' })).toBe('ID-1012-B')
  })
})
