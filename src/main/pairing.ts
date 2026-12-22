import crypto from 'crypto'
import https from 'https'
import tls from 'tls'
import { pinnedAgent } from './targets/remote'
import { parseBody } from './targets/types'
import log from './logger'

/**
 * Enlazar esta PC con la principal:
 * 1. Se lee el certificado que presenta la principal y se calcula su huella.
 * 2. Se manda HMAC(código, huella) por HTTPS fijado a ese mismo certificado.
 *    La principal hace la cuenta con SU huella: si alguien se metió en medio con
 *    otro certificado, no coincide y el enlace se rechaza.
 */
export interface PairResult {
  token: string
  principalName: string
  fingerprint: string
  certPem: string
}

export class PairError extends Error {}

/** Igual que server/src/services/pairing.ts → pairingProof */
function pairingProof(code: string, fingerprint: string): string {
  return crypto.createHmac('sha256', code).update(fingerprint.toUpperCase()).digest('hex')
}

const UNREACHABLE =
  'No se encontró la PC principal en esa dirección. Revisa que esté prendida, con el programa abierto y en la misma red.'

function readPeerCertificate(
  host: string,
  port: number
): Promise<{ pem: string; fingerprint: string }> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, rejectUnauthorized: false, timeout: 5000 }, () => {
      const peer = socket.getPeerCertificate()
      socket.end()
      if (!peer?.raw) return reject(new PairError(UNREACHABLE))
      const x509 = new crypto.X509Certificate(peer.raw)
      resolve({ pem: x509.toString(), fingerprint: x509.fingerprint256 })
    })
    socket.on('timeout', () => socket.destroy(new PairError(UNREACHABLE)))
    socket.on('error', (err) => {
      log.warn(`[enlace] ${host}:${port} no respondió:`, err.message)
      reject(new PairError(UNREACHABLE))
    })
  })
}

export async function pairWithPrincipal(opts: {
  host: string
  port: number
  code: string
  deviceName: string
  /** Si se encontró por UDP, la huella anunciada debe coincidir con la que se ve */
  expectedFingerprint?: string
}): Promise<PairResult> {
  const code = opts.code.replace(/\D/g, '')
  if (code.length !== 6) throw new PairError('El código de enlace tiene 6 números.')
  const peer = await readPeerCertificate(opts.host, opts.port)
  if (opts.expectedFingerprint && opts.expectedFingerprint !== peer.fingerprint) {
    throw new PairError('La PC que respondió no es la que se encontró en la red. Intenta de nuevo.')
  }

  const agent = pinnedAgent({ certPem: peer.pem, fingerprint: peer.fingerprint })
  const body = JSON.stringify({
    deviceName: opts.deviceName,
    proof: pairingProof(code, peer.fingerprint)
  })
  try {
    const res = await new Promise<{ status: number; data: unknown }>((resolve, reject) => {
      const req = https.request(
        {
          host: opts.host,
          port: opts.port,
          path: '/api/pair',
          method: 'POST',
          agent,
          timeout: 10_000,
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
        },
        (r) => {
          let text = ''
          r.on('data', (d) => (text += d))
          r.on('end', () => resolve({ status: r.statusCode ?? 0, data: parseBody(text) }))
        }
      )
      req.on('timeout', () => req.destroy(new PairError(UNREACHABLE)))
      req.on('error', (err) => {
        log.warn(`[enlace] Falló la petición de enlace a ${opts.host}:${opts.port}:`, err.message)
        reject(new PairError(UNREACHABLE))
      })
      req.end(body)
    })
    const data = res.data as Partial<PairResult> & { error?: string }
    if (res.status !== 201 || !data.token) {
      throw new PairError(data.error ?? 'La PC principal rechazó el enlace. Pide un código nuevo.')
    }
    if (data.fingerprint !== peer.fingerprint) {
      throw new PairError('La PC principal respondió con otro certificado. Intenta de nuevo.')
    }
    return {
      token: data.token,
      principalName: data.principalName ?? 'PC principal',
      fingerprint: peer.fingerprint,
      certPem: peer.pem
    }
  } finally {
    agent.destroy()
  }
}
