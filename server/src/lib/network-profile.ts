/**
 * Perfil de red de Windows (lo usa main; aquí para probarlo con vitest). La regla del
 * firewall que crea el instalador solo aplica a redes "Privadas": si la red del local
 * está como "Pública", la otra PC no puede conectarse a la principal.
 */
export interface NetworkProfile {
  name: string
  /** 'Public' | 'Private' | 'DomainAuthenticated' */
  category: string
}

/** PowerShell da un objeto si hay una sola red y una lista si hay varias (o nada). */
export function parseNetworkProfiles(output: string): NetworkProfile[] {
  const text = output.trim()
  if (!text) return []
  const data: unknown = JSON.parse(text)
  const list = Array.isArray(data) ? data : [data]
  const categories = ['Public', 'Private', 'DomainAuthenticated']
  return list
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
    .map((p) => {
      const raw = p.category ?? p.NetworkCategory
      // Por si llega como número del enum: 0 Pública, 1 Privada, 2 Dominio
      const category = typeof raw === 'number' ? (categories[raw] ?? String(raw)) : String(raw)
      return { name: String(p.name ?? p.Name ?? 'Red'), category }
    })
}

export function publicNetworks(list: NetworkProfile[]): NetworkProfile[] {
  return list.filter((p) => p.category === 'Public')
}
