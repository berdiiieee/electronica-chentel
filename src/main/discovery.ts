import dgram from 'dgram'
import os from 'os'

/**
 * Busca la PC principal en la red del local: manda "CHENTEL?v1" por broadcast
 * UDP y junta las respuestas durante 2 s. La respuesta NO es de confianza (UDP
 * no tiene candado): la seguridad está en el código de enlace y en la huella.
 */
export interface FoundPrincipal {
  host: string
  port: number
  name: string
  fingerprint: string
}

export const DISCOVERY_PORT = Number(process.env.CHENTEL_DISCOVERY_PORT) || 47801
const QUESTION = 'CHENTEL?v1'

function broadcastAddresses(): string[] {
  const out = new Set<string>(['255.255.255.255', '127.0.0.1'])
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== 'IPv4' || ni.internal) continue
      const ip = ni.address.split('.').map(Number)
      const mask = ni.netmask.split('.').map(Number)
      out.add(ip.map((b, i) => (b & mask[i]) | (~mask[i] & 255)).join('.'))
    }
  }
  return [...out]
}

export function discoverPrincipals(timeoutMs = 2000): Promise<FoundPrincipal[]> {
  return new Promise((resolve) => {
    const found = new Map<string, FoundPrincipal>()
    const socket = dgram.createSocket('udp4')
    const finish = (): void => {
      try {
        socket.close()
      } catch {
        // ya cerrado
      }
      resolve([...found.values()])
    }
    socket.on('error', finish)
    socket.on('message', (msg, rinfo) => {
      try {
        const data = JSON.parse(msg.toString('utf8')) as Partial<FoundPrincipal> & { app?: string }
        if (data.app !== 'chentel' || !data.fingerprint || !data.port) return
        // Si responde por varias interfaces, se prefiere una IP de red sobre 127.0.0.1
        const prev = found.get(data.fingerprint)
        if (prev && prev.host !== '127.0.0.1') return
        found.set(data.fingerprint, {
          host: rinfo.address,
          port: Number(data.port),
          name: String(data.name ?? 'PC principal').slice(0, 40),
          fingerprint: String(data.fingerprint)
        })
      } catch {
        // respuesta ajena
      }
    })
    socket.bind(0, () => {
      socket.setBroadcast(true)
      for (const addr of broadcastAddresses()) {
        socket.send(QUESTION, DISCOVERY_PORT, addr, () => undefined)
      }
      setTimeout(finish, timeoutMs)
    })
  })
}
