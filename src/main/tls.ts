import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { generate } from 'selfsigned'
import { decryptFromFile, encryptToFile, writeFileAtomic } from './config'
import log from './logger'

/**
 * Opciones del certificado. Las extensiones son obligatorias: el Node de Electron
 * (BoringSSL) no acepta un certificado autofirmado como `ca` si no está marcado
 * como CA ("unable to verify the first certificate"); el Node normal sí.
 */
export const CERT_OPTIONS = {
  keyType: 'ec',
  curve: 'P-256',
  extensions: [
    { name: 'basicConstraints', cA: true, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyCertSign: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true }
  ]
} as const

export interface TlsMaterial {
  cert: string
  key: string
  fingerprint: string
}

/**
 * Certificado propio de la PC principal para el canal de red (HTTPS). Se crea la
 * primera vez y dura 20 años; la otra PC fija su huella al enlazarse, así que
 * no depende de la IP ni de un nombre. La llave privada va cifrada.
 */
export async function ensureCertificate(dataDir: string): Promise<TlsMaterial> {
  const dir = path.join(dataDir, 'tls')
  const certFile = path.join(dir, 'cert.pem')
  const keyFile = path.join(dir, 'key.bin')

  if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
    const cert = fs.readFileSync(certFile, 'utf8')
    const key = decryptFromFile(keyFile)
    if (key) return { cert, key, fingerprint: new crypto.X509Certificate(cert).fingerprint256 }
  }

  log.info('[tls] Creando el certificado de esta PC')
  const pems = await generate([{ name: 'commonName', value: `Chentel ${os.hostname()}` }], {
    ...CERT_OPTIONS,
    extensions: [...CERT_OPTIONS.extensions],
    notBeforeDate: new Date(Date.now() - 24 * 60 * 60_000),
    notAfterDate: new Date(Date.now() + 20 * 365 * 24 * 60 * 60_000)
  })
  encryptToFile(keyFile, pems.private)
  writeFileAtomic(certFile, pems.cert)
  return {
    cert: pems.cert,
    key: pems.private,
    fingerprint: new crypto.X509Certificate(pems.cert).fingerprint256
  }
}
