import fs from 'fs'
import path from 'path'
import { app } from 'electron'

/**
 * Dónde vive cada cosa.
 * - Instalada: datos en AppData (Windows) / Application Support (Mac), que siempre se puede escribir.
 * - Desarrollo: todo en .dev-data/ dentro del proyecto.
 * CHENTEL_DATA_DIR permite usar otra carpeta (pruebas, simular una segunda PC).
 */
export interface AppPaths {
  dataDir: string
  dbPath: string
  logsDir: string
  configPath: string
  migrationsDir: string
  resourcesDir: string
  serverEntry: string
  /** Carpeta de respaldos por defecto: Documentos\Respaldos Chentel en la instalada */
  backupDir: string
}

export function resolvePaths(): AppPaths {
  const packaged = app.isPackaged
  const projectRoot = app.getAppPath()
  const dataDir =
    process.env.CHENTEL_DATA_DIR ??
    (packaged ? path.join(app.getPath('userData'), 'data') : path.join(projectRoot, '.dev-data'))

  const paths: AppPaths = {
    dataDir,
    dbPath: path.join(dataDir, 'chentel.db'),
    logsDir: packaged ? path.join(app.getPath('userData'), 'logs') : path.join(dataDir, 'logs'),
    configPath: path.join(dataDir, 'config.json'),
    migrationsDir: packaged
      ? path.join(process.resourcesPath, 'migrations')
      : path.join(projectRoot, 'server', 'prisma', 'migrations'),
    resourcesDir: packaged ? process.resourcesPath : path.join(projectRoot, 'resources'),
    serverEntry: path.join(__dirname, 'server.js'),
    // En desarrollo y pruebas nunca se escribe en los Documentos reales
    backupDir:
      process.env.CHENTEL_BACKUP_DIR ??
      (packaged
        ? path.join(app.getPath('documents'), 'Respaldos Chentel')
        : path.join(dataDir, 'respaldos'))
  }
  fs.mkdirSync(paths.dataDir, { recursive: true })
  fs.mkdirSync(paths.logsDir, { recursive: true })
  return paths
}

/**
 * En la app instalada el motor de Prisma queda fuera del .asar; se le indica su ruta.
 */
export function prismaEngineEnv(): Record<string, string> {
  if (!app.isPackaged) return {}
  const dir = path.join(
    process.resourcesPath,
    'app.asar.unpacked',
    'node_modules',
    '.prisma',
    'client'
  )
  if (!fs.existsSync(dir)) return {}
  const engine = fs.readdirSync(dir).find((f) => /query_engine.*\.node$/.test(f))
  return engine ? { PRISMA_QUERY_ENGINE_LIBRARY: path.join(dir, engine) } : {}
}
