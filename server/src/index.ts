import path from 'path'
import { once } from 'events'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { loadConfig, sqliteUrl } from './config'
import { runMigrations } from './db/migrate'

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

  // Se cargan después de fijar DATABASE_URL
  const { prisma } = await import('./lib/prisma')
  const { bootstrapDatabase } = await import('./db/bootstrap')
  const { createApp } = await import('./app')
  const { whatsappService, resolveLogoPath } = await import('./services/whatsapp.service')
  const { messageQueue } = await import('./services/message-queue')

  await bootstrapDatabase()

  const app = createApp({ apiToken: config.apiToken, deviceName: config.deviceName })
  const server: Server = app.listen(config.port, config.host)
  await once(server, 'listening')
  const port = (server.address() as AddressInfo).port
  console.log(`[server] Escuchando en ${config.host}:${port}`)
  send({ type: 'ready', port })

  whatsappService.configure(path.join(config.dataDir, 'wa-auth'))
  messageQueue.configure(resolveLogoPath(config.resourcesDir))
  whatsappService.start().catch((err) => console.error('[whatsapp] Error al iniciar:', err))
  messageQueue.start()

  let closing = false
  const shutdown = async (): Promise<void> => {
    if (closing) return
    closing = true
    console.log('[server] Cerrando…')
    messageQueue.stop()
    whatsappService.stop()
    const closed = new Promise<void>((resolve) => server.close(() => resolve()))
    server.closeAllConnections()
    await closed
    await prisma.$disconnect()
    send({ type: 'stopped' })
    process.exit(0)
  }

  parentPort?.on('message', (e) => {
    const data = e.data as { type?: string } | undefined
    if (data?.type === 'shutdown') void shutdown()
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
