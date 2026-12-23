import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import {
  runMigrations,
  listMigrations,
  assertNotNewer,
  NewerDatabaseError
} from '../src/db/migrate'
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

  it('una base de una versión más nueva no se toca: avisa que hay que actualizar', async () => {
    const dir = tempDir()
    const dbPath = path.join(dir, 'chentel.db')
    const backupDir = path.join(dir, 'backup')
    await runMigrations({ dbPath, migrationsDir: MIGRATIONS_DIR, backupDir })

    // La versión nueva aplicó una migración que este programa no trae
    const db = new DatabaseSync(dbPath)
    db.prepare(
      "INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, started_at, applied_steps_count) VALUES ('x', 'x', 1, '29991231000000_futuro', 1, 1)"
    ).run()
    db.close()
    const before = fs.readFileSync(dbPath)

    const err = await runMigrations({ dbPath, migrationsDir: MIGRATIONS_DIR, backupDir }).catch(
      (e) => e
    )
    expect(err).toBeInstanceOf(NewerDatabaseError)
    expect(err.message).toContain('versión más nueva')
    expect(err.message).toContain('No se cambió nada')
    expect(err.unknown).toEqual(['29991231000000_futuro'])
    expect(fs.existsSync(backupDir)).toBe(false) // ni siquiera la copia previa
    expect(fs.readFileSync(dbPath).equals(before)).toBe(true)

    // El mismo archivo como respaldo descifrado tampoco se restaura
    expect(() => assertNotNewer(dbPath, MIGRATIONS_DIR)).toThrow(
      /Este respaldo es de una versión más nueva/
    )
  })

  it('un respaldo de la misma versión (o de una anterior) sí se puede restaurar', async () => {
    const dir = tempDir()
    const dbPath = path.join(dir, 'chentel.db')
    await runMigrations({ dbPath, migrationsDir: MIGRATIONS_DIR, backupDir: path.join(dir, 'b') })
    expect(() => assertNotNewer(dbPath, MIGRATIONS_DIR)).not.toThrow()

    // Anterior: le falta la última migración
    const db = new DatabaseSync(dbPath)
    db.prepare('DELETE FROM _prisma_migrations WHERE migration_name = ?').run(
      listMigrations(MIGRATIONS_DIR).pop()!
    )
    db.close()
    expect(() => assertNotNewer(dbPath, MIGRATIONS_DIR)).not.toThrow()
  })
})
