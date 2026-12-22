import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { DatabaseSync, backup } from 'node:sqlite'

/**
 * IMPORTANTE: este módulo usa el SQLite que trae Node (node:sqlite). Solo debe
 * abrir la base ANTES de que Prisma se conecte. Dos copias distintas de SQLite
 * abiertas sobre el mismo archivo en el mismo proceso no respetan los bloqueos
 * de la otra y pueden dañar la base (https://sqlite.org/howtocorrupt.html, 2.2.1).
 * Con Prisma conectado, todo acceso a la base va por Prisma.
 *
 * Aplica las migraciones de Prisma (server/prisma/migrations/<nombre>/migration.sql)
 * al abrir la app, igual que `prisma migrate deploy` y usando su misma tabla
 * _prisma_migrations. Así la versión instalada crea y actualiza su base sola, y
 * `prisma migrate dev` sigue funcionando en desarrollo.
 */
export interface MigrationResult {
  applied: string[]
  backupPath: string | null
}

const MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                    TEXT PRIMARY KEY NOT NULL,
    "checksum"              TEXT NOT NULL,
    "finished_at"           DATETIME,
    "migration_name"        TEXT NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        DATETIME,
    "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
)`

export function listMigrations(migrationsDir: string): string[] {
  if (!fs.existsSync(migrationsDir))
    throw new Error(`No existe la carpeta de migraciones: ${migrationsDir}`)
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter(
      (d) => d.isDirectory() && fs.existsSync(path.join(migrationsDir, d.name, 'migration.sql'))
    )
    .map((d) => d.name)
    .sort()
}

export async function runMigrations(opts: {
  dbPath: string
  migrationsDir: string
  /** Carpeta para la copia de seguridad que se hace antes de migrar una base con datos */
  backupDir: string
}): Promise<MigrationResult> {
  fs.mkdirSync(path.dirname(opts.dbPath), { recursive: true })
  const existed = fs.existsSync(opts.dbPath) && fs.statSync(opts.dbPath).size > 0
  const db = new DatabaseSync(opts.dbPath)
  try {
    // WAL: lecturas y escrituras al mismo tiempo, y copias consistentes en caliente
    db.exec('PRAGMA journal_mode = WAL')
    db.exec('PRAGMA busy_timeout = 10000')
    db.exec(MIGRATIONS_TABLE)

    const appliedRows = db
      .prepare(
        'SELECT migration_name, checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'
      )
      .all() as Array<{ migration_name: string; checksum: string }>
    const applied = new Map(appliedRows.map((r) => [r.migration_name, r.checksum]))

    const all = listMigrations(opts.migrationsDir)
    const pending = all.filter((name) => !applied.has(name))
    if (pending.length === 0) return { applied: [], backupPath: null }

    // Copia de seguridad antes de tocar una base que ya tiene datos
    let backupPath: string | null = null
    if (existed && applied.size > 0) {
      fs.mkdirSync(opts.backupDir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      backupPath = path.join(opts.backupDir, `antes-de-${pending[0]}-${stamp}.db`)
      await backup(db, backupPath)
    }

    for (const name of pending) {
      const sql = fs.readFileSync(path.join(opts.migrationsDir, name, 'migration.sql'), 'utf8')
      const checksum = crypto.createHash('sha256').update(sql).digest('hex')
      const id = crypto.randomUUID()
      const startedAt = Date.now()
      db.exec('PRAGMA foreign_keys = OFF')
      db.exec('BEGIN')
      try {
        db.exec(sql)
        const violations = db.prepare('PRAGMA foreign_key_check').all()
        if (violations.length > 0) throw new Error(`La migración ${name} dejó relaciones rotas`)
        db.prepare(
          'INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, started_at, applied_steps_count) VALUES (?, ?, ?, ?, ?, 1)'
        ).run(id, checksum, Date.now(), name, startedAt)
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw new Error(
          `No se pudo aplicar la migración ${name}: ${err instanceof Error ? err.message : err}`
        )
      } finally {
        db.exec('PRAGMA foreign_keys = ON')
      }
    }
    return { applied: pending, backupPath }
  } finally {
    db.close()
  }
}
