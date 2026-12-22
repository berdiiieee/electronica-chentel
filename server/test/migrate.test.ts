import path from 'path'
import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations, listMigrations } from '../src/db/migrate'
import { MIGRATIONS_DIR, tempDir } from './helpers'

describe('migrador', () => {
  it('crea la base desde cero y se puede correr dos veces sin daño', async () => {
    const dir = tempDir()
    const dbPath = path.join(dir, 'chentel.db')
    const opts = { dbPath, migrationsDir: MIGRATIONS_DIR, backupDir: path.join(dir, 'backup') }

    const first = await runMigrations(opts)
    expect(first.applied).toEqual(listMigrations(MIGRATIONS_DIR))
    expect(first.backupPath).toBeNull() // base nueva: no hace falta respaldo

    const second = await runMigrations(opts)
    expect(second.applied).toEqual([])

    const db = new DatabaseSync(dbPath)
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]
    ).map((t) => t.name)
    expect(tables).toEqual(
      expect.arrayContaining(['service_notes', 'clients', 'counters', '_prisma_migrations'])
    )
    const mode = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }
    expect(mode.journal_mode).toBe('wal')
    db.close()
  })
})
