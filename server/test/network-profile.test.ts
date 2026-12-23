import { describe, expect, it } from 'vitest'
import { parseNetworkProfiles, publicNetworks } from '../src/lib/network-profile'

describe('perfil de red de Windows', () => {
  it('entiende una red sola, varias o ninguna', () => {
    expect(parseNetworkProfiles('{"name":"Red del local","category":"Public"}')).toEqual([
      { name: 'Red del local', category: 'Public' }
    ])
    const two = parseNetworkProfiles(
      '[{"name":"Ethernet","category":"Private"},{"name":"Wi-Fi","category":"Public"}]'
    )
    expect(two).toHaveLength(2)
    expect(publicNetworks(two)).toEqual([{ name: 'Wi-Fi', category: 'Public' }])
    expect(parseNetworkProfiles('')).toEqual([])
  })

  it('acepta el número del enum (PowerShell 5) y los nombres de Windows', () => {
    expect(parseNetworkProfiles('{"Name":"Red","NetworkCategory":0}')).toEqual([
      { name: 'Red', category: 'Public' }
    ])
    expect(parseNetworkProfiles('{"Name":"Red","NetworkCategory":1}')[0].category).toBe('Private')
  })
})
