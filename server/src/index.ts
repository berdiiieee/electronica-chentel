import path from 'path'
import { once } from 'events'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { loadConfig, sqliteUrl } from './config'
import { listMigrations, runMigrations } from './db/migrate'
import { setAppInfo } from './services/app-info'

/**
 * Servidor interno de Chentel. Lo arranca el proceso principal de Electron como
 * "utilityProcess" (ver src/main/server-process.ts) y se comunica con él por
 * mensajes: { type: 'ready', port } al estar listo, { type: 'shutdown' } para cerrar.
 */
interface ParentPort {
  postMessage(message: unknown): void
  on(event: 'message', listener: (e: { data: unknown }) => void): void
}
const parentPort = (process as unknown as { parentPort?: ParentPort }).parentPort

function send(message: Record<string, unknown>): void {
  parentPort?.postMessage(message)
}

async function main(): Promise<void> {
  const config = loadConfig()
  process.env.DATABASE_URL = sqliteUrl(config.dbPath)

  const migrations = await runMigrations({
    dbPath: config.dbPath,
    migrationsDir: config.migrationsDir,
    backupDir: path.join(config.dataDir, 'antes-de-actualizar')
  })
  if (migrations.applied.length) {
    console.log(`[db] Migraciones aplicadas: ${migrations.applied.join(', ')}`)
  }
  setAppInfo({
    version: config.appVersion,
    schema: listMigrations(config.migrationsDir).pop() ?? 'desconocido'
  })

  // Se cargan después de fijar DATABASE_URL
  const { prisma } = await import('./lib/prisma')
  const { bootstrapDatabase } = await import('./db/bootstrap')
  const { createApp } = await import('./app')
  const { whatsappService, resolveLogoPath } = await import('./services/whatsapp.service')
  const { messageQueue } = await import('./services/message-queue')
  const { requireApiToken } = await import('./middleware/auth')
  const { setPrincipalName, getPrincipalName } = await import('./services/device-name')
  const { startLan } = await import('./lan')
  const backup = await import('./services/backup')

  await bootstrapDatabase()
  setPrincipalName(config.deviceName)

  const app = createApp({
    auth: requireApiToken(config.apiToken, getPrincipalName),
    scope: 'local'
  })
  const server: Server = app.listen(config.port, config.host)
  await once(server, 'listening')
  const port = (server.address() as AddressInfo).port
  console.log(`[server] Escuchando en ${config.host}:${port}`)
  send({ type: 'ready', port })

  backup.configureBackups({
    dataDir: config.dataDir,
    defaultFolder: process.env.CHENTEL_BACKUP_DEFAULT_DIR || path.join(config.dataDir, 'respaldos'),
    // La llave nueva la guarda main con la protección del sistema
    onNewKey: (key) => send({ type: 'backup-key-new', key: key.toString('base64') })
  })
  backup.startScheduler(Number(process.env.CHENTEL_BACKUP_INITIAL_DELAY_MS ?? 60_000))

  whatsappService.configure(path.join(config.dataDir, 'wa-auth'))
  messageQueue.configure(resolveLogoPath(config.resourcesDir))
  whatsappService.start().catch((err) => console.error('[whatsapp] Error al iniciar:', err))
  messageQueue.start()

  // Canal de red: main manda el certificado por mensaje (la llave privada no va en variables de entorno)
  let lan: Awaited<ReturnType<typeof startLan>> | null = null
  const openLan = async (opts: {
    cert: string
    key: string
    port: number
    discoveryPort: number
  }): Promise<void> => {
    if (lan) return
    try {
      lan = await startLan(opts)
      send({ type: 'lan-ready', port: lan.port, fingerprint: lan.fingerprint })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error('[lan] No se pudo abrir el canal de red:', message)
      send({ type: 'lan-error', message })
    }
  }

  let closing = false
  const shutdown = async (): Promise<void> => {
    if (closing) return
    closing = true
    console.log('[server] Cerrando…')
    messageQueue.stop()
    whatsappService.stop()
    backup.stopScheduler()
    await backup.backupOnShutdown().catch((err) => console.error('[respaldo] Al cerrar:', err))
    await lan?.close().catch(() => undefined)
    const closed = new Promise<void>((resolve) => server.close(() => resolve()))
    server.closeAllConnections()
    await closed
    await prisma.$disconnect()
    send({ type: 'stopped' })
    process.exit(0)
  }

  parentPort?.on('message', (e) => {
    const data = e.data as
      | {
          type?: string
          cert?: string
          key?: string
          port?: number
          discoveryPort?: number
          name?: string
        }
      | undefined
    if (data?.type === 'shutdown') void shutdown()
    if (data?.type === 'lan' && data.cert && data.key) {
      void openLan({
        cert: data.cert,
        key: data.key,
        port: data.port ?? 47800,
        discoveryPort: data.discoveryPort ?? 47801
      })
    }
    if (data?.type === 'device-name' && data.name) setPrincipalName(data.name)
    if (data?.type === 'backup-key' && data.key) backup.setDataKey(Buffer.from(data.key, 'base64'))
  })
  process.on('SIGTERM', () => void shutdown())
  process.on('SIGINT', () => void shutdown())
}

main().catch((err) => {
  console.error(
    '[server] No pudo arrancar:',
    err instanceof Error ? (err.stack ?? err.message) : err
  )
  send({ type: 'fatal', message: err instanceof Error ? err.message : String(err) })
  setTimeout(() => process.exit(1), 100)
})
