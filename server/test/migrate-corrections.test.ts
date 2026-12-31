import fs from 'fs'
import path from 'path'
import { expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { listMigrations, runMigrations } from '../src/db/migrate'
import { MIGRATIONS_DIR, tempDir } from './helpers'

const CORRECTIONS = '20261231000000_corrections'

/** Todo lo de una tabla, con las columnas que ya tenía */
const dump = (db: DatabaseSync, table: string, columns = '*'): unknown[] =>
  db.prepare(`SELECT ${columns} FROM ${table} ORDER BY id`).all()

it('al pasar de la 1.0.8 siguen todas las notas, clientes y teléfonos', async () => {
  const dir = tempDir()
  const oldDir = path.join(dir, 'migraciones-1.0.8')
  for (const name of listMigrations(MIGRATIONS_DIR).filter((n) => n < CORRECTIONS))
    fs.cpSync(path.join(MIGRATIONS_DIR, name), path.join(oldDir, name), { recursive: true })
  const dbPath = path.join(dir, 'chentel.db')
  await runMigrations({ dbPath, migrationsDir: oldDir, backupDir: path.join(dir, 'b') })

  let db = new DatabaseSync(dbPath)
  const insert = (table: string, row: Record<string, string | number | null>): void => {
    const keys = Object.keys(row)
    db.prepare(
      `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`
    ).run(...Object.values(row))
  }
  const now = Date.now()
  for (let i = 1; i <= 300; i++) {
    const p = String(i).padStart(4, '0')
    insert('clients', {
      id: `c${p}`,
      name: `Cliente ${i}`,
      phone: `000000${p}`,
      phone_country: i % 7 ? 'mx' : 'us',
      other_names: i % 5 ? null : 'Otro nombre',
      deleted_at: i % 50 ? null : now,
      updated_at: now
    })
    insert('client_phones', { id: `p${p}`, phone: `000001${p}`, client_id: `c${p}` })
    insert('service_notes', {
      id: `n${p}`,
      ticket_seq: i,
      ticket_number: `ID-${p}`,
      client_id: `c${p}`,
      deposit: i % 3 ? null : 200,
      original_note_id: i > 10 && i % 10 === 0 ? 'n0001' : null,
      updated_at: now
    })
    insert('note_items', {
      id: `i${p}`,
      letter: 'A',
      brand: 'HP',
      defect: 'No prende',
      status: i % 4 ? 'pending' : 'unrepairable',
      note_id: `n${p}`,
      updated_at: now
    })
    insert('whatsapp_messages', {
      id: `m${p}`,
      '"to"': `000000${p}`,
      message: 'Recibido',
      status: i % 9 ? 'sent' : 'failed',
      service_note_id: `n${p}`,
      updated_at: now
    })
  }
  const TABLES = ['clients', 'client_phones', 'service_notes', 'note_items', 'whatsapp_messages']
  const columns = Object.fromEntries(
    TABLES.map((t) => [
      t,
      (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[])
        .map((c) => `"${c.name}"`)
        .join(',')
    ])
  )
  const before = TABLES.map((t) => dump(db, t, columns[t]))
  db.close()

  const result = await runMigrations({
    dbPath,
    migrationsDir: MIGRATIONS_DIR,
    backupDir: path.join(dir, 'b')
  })
  expect(result.applied[0]).toBe(CORRECTIONS)
  expect(result.backupPath).toBeTruthy()

  db = new DatabaseSync(dbPath)
  db.exec('PRAGMA foreign_keys = ON')
  expect(TABLES.map((t) => dump(db, t, columns[t]))).toEqual(before)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })

  // Varios sin teléfono sí; dos con el mismo, no
  insert('clients', { id: 'x1', name: 'Sin teléfono', phone: null, updated_at: now })
  insert('clients', { id: 'x2', name: 'Otro sin teléfono', phone: null, updated_at: now })
  expect(() =>
    insert('clients', { id: 'x3', name: 'Repetido', phone: '0000000001', updated_at: now })
  ).toThrow(/UNIQUE/)
  // Las relaciones siguen apuntando a la tabla nueva
  expect(() => db.exec(`DELETE FROM clients WHERE id = 'c0001'`)).toThrow(/FOREIGN KEY/)
  db.exec(`UPDATE note_items SET notice_message_id = 'm0002' WHERE id = 'i0002'`)
  db.exec(`DELETE FROM whatsapp_messages WHERE id = 'm0002'`)
  expect(
    db.prepare(`SELECT notice_message_id AS m FROM note_items WHERE id = 'i0002'`).get()
  ).toEqual({ m: null })
  db.close()
})

const LETTERS = '20261231120000_letters_removed_items'

it('al pasar de la 1.0.9 las notas de varios aparatos conservan su letra', async () => {
  const dir = tempDir()
  const oldDir = path.join(dir, 'migraciones-1.0.9')
  for (const name of listMigrations(MIGRATIONS_DIR).filter((n) => n < LETTERS))
    fs.cpSync(path.join(MIGRATIONS_DIR, name), path.join(oldDir, name), { recursive: true })
  const dbPath = path.join(dir, 'chentel.db')
  await runMigrations({ dbPath, migrationsDir: oldDir, backupDir: path.join(dir, 'b') })

  let db = new DatabaseSync(dbPath)
  const now = Date.now()
  db.prepare(`INSERT INTO clients (id, name, updated_at) VALUES ('c', 'Cliente', ?)`).run(now)
  // Uno solo, dos, y uno al que ya le habían quitado el A
  for (const [i, letters] of ['A', 'AB', 'B'].entries()) {
    db.prepare(
      `INSERT INTO service_notes (id, ticket_seq, ticket_number, client_id, updated_at) VALUES (?, ?, ?, 'c', ?)`
    ).run(`n${i}`, i + 1, `ID-${i + 1}`, now)
    for (const letter of letters)
      db.prepare(
        `INSERT INTO note_items (id, letter, brand, defect, note_id, updated_at) VALUES (?, ?, 'HP', 'x', ?, ?)`
      ).run(`i${i}${letter}`, letter, `n${i}`, now)
  }
  const items = dump(db, 'note_items')
  db.close()

  const result = await runMigrations({
    dbPath,
    migrationsDir: MIGRATIONS_DIR,
    backupDir: path.join(dir, 'b')
  })
  expect(result.applied).toEqual([LETTERS])
  expect(result.backupPath).toBeTruthy()
  db = new DatabaseSync(dbPath)
  expect(db.prepare('SELECT lettered FROM service_notes ORDER BY id').all()).toEqual([
    { lettered: 0 },
    { lettered: 1 },
    { lettered: 1 }
  ])
  expect(dump(db, 'note_items')).toEqual(items)
  expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
  db.close()
})
