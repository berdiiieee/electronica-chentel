import { describe, expect, it } from 'vitest'
import { numberForms, resolveNumber, type NumberLookup } from '../src/lib/whatsapp-number'

const PHONE = '0000001001'
const jid = (n: string): string => `${n}@s.whatsapp.net`

/** WhatsApp de mentiras: contesta de cada número si está entre los registrados */
function fake(registered: string[]): { lookup: NumberLookup; asked: string[][] } {
  const asked: string[][] = []
  return {
    asked,
    lookup: async (numbers) => {
      asked.push(numbers)
      return numbers.map((n) => ({ jid: jid(n), exists: registered.includes(n) }))
    }
  }
}

describe('¿ese número tiene WhatsApp?', () => {
  it('uno de México se busca como 52 y como 521 en la misma consulta', async () => {
    expect(numberForms(PHONE, 'mx')).toEqual([`52${PHONE}`, `521${PHONE}`])
    for (const registered of [`52${PHONE}`, `521${PHONE}`]) {
      const { lookup, asked } = fake([registered])
      expect(await resolveNumber(lookup, PHONE, 'mx')).toEqual({
        result: 'exists',
        jid: jid(registered)
      })
      expect(asked).toHaveLength(1)
    }
  })

  it('si no contesta, contesta vacío o truena, no es un "no tiene"', async () => {
    const silent: NumberLookup[] = [
      async () => undefined,
      async () => [],
      async () => Promise.reject(new Error('timeout'))
    ]
    for (const lookup of silent)
      expect(await resolveNumber(lookup, PHONE, 'mx')).toEqual({ result: 'unknown' })
  })

  it('"no tiene" solo si WhatsApp lo dice dos veces', async () => {
    let calls = 0
    const flaky: NumberLookup = async (numbers) =>
      numbers.map((n) => ({ jid: jid(n), exists: ++calls > 2 }))
    expect((await resolveNumber(flaky, PHONE, 'mx')).result).toBe('exists')

    const { lookup } = fake([])
    expect(await resolveNumber(lookup, PHONE, 'mx')).toEqual({
      result: 'missing',
      otherCountry: null
    })
  })

  it('si existe en el otro país lo dice, pero no lo da por bueno', async () => {
    expect(await resolveNumber(fake([`1${PHONE}`]).lookup, PHONE, 'mx')).toEqual({
      result: 'missing',
      otherCountry: 'us'
    })
    expect(await resolveNumber(fake([`52${PHONE}`]).lookup, PHONE, 'us')).toEqual({
      result: 'missing',
      otherCountry: 'mx'
    })
  })
})
