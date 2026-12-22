import crypto from 'crypto'
import dgram from 'dgram'
import https from 'https'
import { once } from 'events'
import type { AddressInfo } from 'net'
import { createApp } from './app'
import { requireDeviceToken } from './middleware/auth'
import { setLanInfo } from './services/lan-info'
import { getPrincipalName } from './services/device-name'

/**
 * Canal de red de la PC principal:
 * - HTTPS en 0.0.0.0:<puerto> con certificado propio; las PCs enlazadas fijan su huella.
 * - UDP: responde "CHENTEL?v1" para que la otra PC la encuentre sin escribir la IP.
 */
export const DISCOVERY_QUESTION = 'CHENTEL?v1'

export interface LanOptions {
  cert: string
  key: string
  port: number
  discoveryPort: number
}

export interface LanHandle {
  port: number
  fingerprint: string
  close: () => Promise<void>
}

export async function startLan(opts: LanOptions): Promise<LanHandle> {
  const fingerprint = new crypto.X509Certificate(opts.cert).fingerprint256
  const app = createApp({ auth: requireDeviceToken(), scope: 'lan' })
  const server = https.createServer({ cert: opts.cert, key: opts.key, minVersion: 'TLSv1.2' }, app)
  server.listen(opts.port, '0.0.0.0')
  await Promise.race([
    once(server, 'listening'),
    once(server, 'error').then(([err]) => {
      throw err
    })
  ])
  const port = (server.address() as AddressInfo).port
  setLanInfo({ fingerprint, port })

  const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true })
  udp.on('message', (msg, rinfo) => {
    if (msg.toString('utf8').trim() !== DISCOVERY_QUESTION) return
    const answer = JSON.stringify({
      app: 'chentel',
      v: 1,
      name: getPrincipalName(),
      port,
      fingerprint
    })
    udp.send(answer, rinfo.port, rinfo.address)
  })
  udp.on('error', (err) => console.warn('[lan] Búsqueda en red (UDP) falló:', err.message))
  try {
    udp.bind(opts.discoveryPort)
    await once(udp, 'listening')
  } catch (err) {
    // Sin búsqueda automática todavía se puede escribir la IP a mano
    console.warn(
      '[lan] No se pudo abrir la búsqueda en red:',
      err instanceof Error ? err.message : err
    )
  }

  console.log(`[lan] Escuchando en la red: 0.0.0.0:${port} (UDP ${opts.discoveryPort})`)
  return {
    port,
    fingerprint,
    async close() {
      setLanInfo(null)
      try {
        udp.close()
      } catch {
        // ya cerrado
      }
      const closed = new Promise<void>((resolve) => server.close(() => resolve()))
      server.closeAllConnections()
      await closed
    }
  }
}
