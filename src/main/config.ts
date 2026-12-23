import fs from 'fs'
import path from 'path'
import { safeStorage } from 'electron'

/**
 * Configuración de ESTA computadora (no se comparte con la otra PC):
 * dataDir/config.json. La escribe solo el proceso principal.
 */
export interface PrincipalLink {
  host: string
  port: number
  /** Huella sha256 del certificado de la principal (AA:BB:...) */
  fingerprint: string
  certPem: string
  /** Nombre de la principal, por ejemplo "Taller" */
  name: string
}

export interface AppConfig {
  mode?: 'principal' | 'secundaria'
  deviceName?: string
  principal?: PrincipalLink
  /** PC secundaria: su copia diaria del respaldo de la principal */
  secondaryCopy?: { lastAt: string; file: string }
  /** Impresora de etiquetas de esta PC (la DYMO). Sin elegir, se abre el diálogo del sistema. */
  labelPrinter?: string | null
  /** Forma de mandar la etiqueta a esa impresora (ver label-print.ts) */
  labelPrintMode?: string
  /** Márgenes de la etiqueta en mm (ver label-print.ts); antes solo izquierdo y derecho */
  labelMargins?: { top?: number; right?: number; bottom?: number; left?: number }
  /** Diseño de la etiqueta del aparato: 'columnas' o 'renglones' */
  labelDesign?: string
  /** Tamaño de letra de la etiqueta en % */
  labelScale?: number
}

export function readConfig(configPath: string): AppConfig {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as AppConfig
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** Escritura atómica: archivo temporal y luego rename (nunca queda a medias). */
export function writeFileAtomic(file: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, data)
  fs.renameSync(tmp, file)
}

export function writeConfig(configPath: string, config: AppConfig): void {
  writeFileAtomic(configPath, JSON.stringify(config, null, 2))
}

/* ------------------------------------------------------------------ */
/* Secretos: cifrados con la protección del sistema (DPAPI en Windows,  */
/* Llavero en Mac). Nunca se guardan en texto plano.                    */
/* ------------------------------------------------------------------ */

export class SecretStorageError extends Error {}

export function assertEncryptionAvailable(): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new SecretStorageError(
      'Esta computadora no permite guardar datos protegidos. Revisa que la sesión de Windows tenga contraseña o avisa al encargado.'
    )
  }
}

export function encryptToFile(file: string, text: string): void {
  assertEncryptionAvailable()
  writeFileAtomic(file, safeStorage.encryptString(text))
}

export function decryptFromFile(file: string): string | null {
  if (!fs.existsSync(file)) return null
  assertEncryptionAvailable()
  return safeStorage.decryptString(fs.readFileSync(file))
}

/** deviceToken: llave de la PC secundaria. backupKey: llave de datos de los respaldos (base64). */
type Secrets = Partial<Record<'deviceToken' | 'backupKey', string>>

function secretsPath(dataDir: string): string {
  return path.join(dataDir, 'secretos.bin')
}

function readSecrets(dataDir: string): Secrets {
  const text = decryptFromFile(secretsPath(dataDir))
  if (!text) return {}
  try {
    return JSON.parse(text) as Secrets
  } catch {
    return {}
  }
}

export function readSecret(dataDir: string, key: keyof Secrets): string | null {
  return readSecrets(dataDir)[key] ?? null
}

export function writeSecret(dataDir: string, key: keyof Secrets, value: string | null): void {
  const secrets = readSecrets(dataDir)
  if (value === null) delete secrets[key]
  else secrets[key] = value
  encryptToFile(secretsPath(dataDir), JSON.stringify(secrets))
}
