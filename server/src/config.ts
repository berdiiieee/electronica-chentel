import os from 'os'
import path from 'path'

/**
 * Configuración del servidor interno. La pone el proceso principal de Electron
 * (src/main/server-process.ts) en variables de entorno al arrancarlo.
 */
export interface ServerConfig {
  /** Carpeta de datos (base, sesión de WhatsApp, respaldos previos a migraciones) */
  dataDir: string
  /** Ruta del archivo SQLite */
  dbPath: string
  /** Carpeta con las migraciones (server/prisma/migrations) */
  migrationsDir: string
  /** Carpeta con recursos (logo) */
  resourcesDir: string
  host: string
  port: number
  /** Llave que debe traer cada petición (Authorization: Bearer ...) */
  apiToken: string
  /** Nombre de esta PC, para "borrado por" y el historial */
  deviceName: string
  /** Versión del programa (app.getVersion() en main) */
  appVersion: string
}

function required(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Falta la variable de entorno ${name}`)
  return v
}

export function loadConfig(): ServerConfig {
  const dataDir = required('CHENTEL_DATA_DIR')
  return {
    dataDir,
    dbPath: process.env.CHENTEL_DB_PATH ?? path.join(dataDir, 'chentel.db'),
    migrationsDir: required('CHENTEL_MIGRATIONS_DIR'),
    resourcesDir: process.env.CHENTEL_RESOURCES_DIR ?? '',
    host: process.env.CHENTEL_HOST ?? '127.0.0.1',
    port: Number(process.env.CHENTEL_PORT ?? 0),
    apiToken: required('CHENTEL_API_TOKEN'),
    deviceName: process.env.CHENTEL_DEVICE_NAME ?? os.hostname(),
    appVersion: process.env.CHENTEL_APP_VERSION ?? 'dev'
  }
}

/** URL de Prisma para un archivo SQLite (también en Windows: C:/...). */
export function sqliteUrl(dbPath: string): string {
  return `file:${dbPath.replace(/\\/g, '/')}`
}
