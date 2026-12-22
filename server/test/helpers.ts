import fs from 'fs'
import os from 'os'
import path from 'path'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import { sqliteUrl } from '../src/config'
import { runMigrations } from '../src/db/migrate'

export const MIGRATIONS_DIR = path.join(__dirname, '..', 'prisma', 'migrations')

export function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'chentel-test-'))
}

export interface TestServer {
  dir: string
  dbPath: string
  token: string
  /** Llaves de respaldo que el servidor pidió guardar (en la app las guarda main) */
  backupKeys: Buffer[]
  /** SQL directo por Prisma (nunca abrir la base con otra copia de SQLite mientras Prisma está conectado) */
  sql: <T = unknown>(query: string, ...params: unknown[]) => Promise<T[]>
  exec: (statement: string, ...params: unknown[]) => Promise<void>
  req: <T = unknown>(
    method: string,
    url: string,
    body?: unknown,
    token?: string | null
  ) => Promise<{ status: number; data: T }>
  /** Respuesta sin convertir (para descargas) */
  raw: (method: string, url: string) => Promise<Response>
  close: () => Promise<void>
}

/** Arranca el servidor real sobre una base SQLite nueva en una carpeta temporal. */
export async function startTestServer(): Promise<TestServer> {
  const dir = tempDir()
  const dbPath = path.join(dir, 'chentel.db')
  process.env.DATABASE_URL = sqliteUrl(dbPath)
  await runMigrations({
    dbPath,
    migrationsDir: MIGRATIONS_DIR,
    backupDir: path.join(dir, 'backup')
  })

  const { prisma } = await import('../src/lib/prisma')
  const { bootstrapDatabase } = await import('../src/db/bootstrap')
  const { createApp } = await import('../src/app')
  const { requireApiToken } = await import('../src/middleware/auth')
  const { configureBackups } = await import('../src/services/backup')
  const { setPrincipalName } = await import('../src/services/device-name')
  setPrincipalName('PC-PRUEBA')
  await bootstrapDatabase()
  const backupKeys: Buffer[] = []
  configureBackups({
    dataDir: dir,
    defaultFolder: path.join(dir, 'respaldos'),
    onNewKey: (key) => backupKeys.push(key)
  })

  const token = 'token-de-prueba'
  const server: Server = createApp({
    auth: requireApiToken(token, () => 'PC-PRUEBA'),
    scope: 'local'
  }).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    dir,
    dbPath,
    token,
    backupKeys,
    sql: (query, ...params) => prisma.$queryRawUnsafe(query, ...params),
    async exec(statement, ...params) {
      await prisma.$executeRawUnsafe(statement, ...params)
    },
    async req(method, url, body, useToken = token) {
      const res = await fetch(base + url, {
        method,
        headers: {
          ...(useToken ? { Authorization: `Bearer ${useToken}` } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      })
      const text = await res.text()
      return { status: res.status, data: text ? JSON.parse(text) : null }
    },
    raw: (method, url) =>
      fetch(base + url, { method, headers: { Authorization: `Bearer ${token}` } }),
    async close() {
      server.closeAllConnections()
      await new Promise((r) => server.close(r))
      await prisma.$disconnect()
    }
  }
}
