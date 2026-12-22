import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations, listMigrations } from '../src/db/migrate'
import { MIGRATIONS_DIR, tempDir } from './helpers'

const ITEMS_MIGRATION = '20261222230000_note_items'

/** Una base con el esquema de la fase B (antes de varios aparatos por nota). */
async function baseDeFaseB(dir: string): Promise<string> {
  const oldDir = path.join(dir, 'migraciones-b')
  for (const name of listMigrations(MIGRATIONS_DIR).filter((n) => n < ITEMS_MIGRATION)) {
    fs.cpSync(path.join(MIGRATIONS_DIR, name), path.join(oldDir, name), { recursive: true })
  }
  const dbPath = path.join(dir, 'chentel.db')
  await runMigrations({ dbPath, migrationsDir: oldDir, backupDir: path.join(dir, 'b') })

  const db = new DatabaseSync(dbPath)
  const now = Date.now()
  db.exec(
    `INSERT INTO clients (id, name, phone, updated_at) VALUES ('c1', 'Ana', '0000003001', ${now})`
  )
  db.exec(
    `INSERT INTO technicians (id, name, name_key, updated_at) VALUES ('t1', 'Vicente', 'vicente', ${now})`
  )
  const insert = db.prepare(`INSERT INTO service_notes
    (id, ticket_seq, ticket_number, device_type, brand, model, defect, notes, status, work_done,
     final_cost, repaired_by_id, delivered_at, notified_at, original_note_id, rework, search_text,
     client_id, updated_at)
    VALUES (?, ?, ?, 'Smartphone', ?, 'X', ?, 'nota', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'c1', ?)`)
  insert.run(
    'n1',
    1,
    'ID-0001',
    'Apple',
    'Pantalla',
    'delivered',
    'Cambio',
    1500,
    't1',
    now,
    now,
    null,
    0,
    'id-0001 apple',
    now
  )
  insert.run(
    'n2',
    2,
    'ID-0002',
    'Apple',
    'Otra vez',
    'pending',
    null,
    null,
    null,
    null,
    null,
    'n1',
    1,
    'id-0002',
    now
  )
  insert.run(
    'n3',
    3,
    'ID-0003',
    'LG',
    'Sin arreglo',
    'unrepairable',
    null,
    null,
    null,
    null,
    null,
    null,
    0,
    'id-0003',
    now
  )
  db.exec(
    `INSERT INTO warranties (id, end_date, service_note_id, updated_at) VALUES ('w1', ${now + 86400000}, 'n1', ${now})`
  )
  db.exec(
    `INSERT INTO whatsapp_messages (id, "to", message, service_note_id, updated_at) VALUES ('m1', '0000003001', 'hola', 'n1', ${now})`
  )
  db.close()
  return dbPath
}

describe('migración a varios aparatos por nota', () => {
  it('cada nota vieja queda con un aparato A y conserva garantía, reingreso y mensajes', async () => {
    const dir = tempDir()
    const dbPath = await baseDeFaseB(dir)

    const result = await runMigrations({
      dbPath,
      migrationsDir: MIGRATIONS_DIR,
      backupDir: path.join(dir, 'antes')
    })
    expect(result.applied).toContain(ITEMS_MIGRATION)
    expect(result.backupPath).toBeTruthy() // copia antes de migrar

    const db = new DatabaseSync(dbPath)
    const items = db.prepare('SELECT * FROM note_items ORDER BY note_id').all() as Array<
      Record<string, unknown>
    >
    expect(items).toHaveLength(3)
    expect(items.every((i) => i.letter === 'A')).toBe(true)

    const [a1, a2, a3] = items
    expect(a1).toMatchObject({
      note_id: 'n1',
      brand: 'Apple',
      defect: 'Pantalla',
      status: 'delivered',
      work_done: 'Cambio',
      final_cost: 1500,
      repaired_by_id: 't1',
      notes: 'nota'
    })
    expect(a1.delivered_at).toBeTruthy()
    expect(a1.notified_at).toBeTruthy()
    expect(a2).toMatchObject({ note_id: 'n2', rework: 1, original_item_id: a1.id })
    expect(a3).toMatchObject({ status: 'unrepairable', delivered_at: null })

    const w = db.prepare('SELECT note_item_id FROM warranties').get() as { note_item_id: string }
    expect(w.note_item_id).toBe(a1.id)

    const notes = db
      .prepare('SELECT id, status, original_note_id FROM service_notes ORDER BY id')
      .all() as Array<{ id: string; status: string; original_note_id: string | null }>
    expect(notes.map((n) => n.status)).toEqual(['delivered', 'pending', 'completed'])
    expect(notes[1].original_note_id).toBe('n1')

    const m = db.prepare('SELECT service_note_id FROM whatsapp_messages').get() as {
      service_note_id: string
    }
    expect(m.service_note_id).toBe('n1')

    const cols = (db.prepare('PRAGMA table_info(service_notes)').all() as { name: string }[]).map(
      (c) => c.name
    )
    expect(cols).not.toContain('brand')
    const indexes = (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'service_notes'"
        )
        .all() as {
        name: string
      }[]
    ).map((i) => i.name)
    expect(indexes).toEqual(
      expect.arrayContaining(['service_notes_status_date_idx', 'service_notes_ticket_number_key'])
    )
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    db.close()
  })
})
