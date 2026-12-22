import fs from 'fs'
import path from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'
import {
  decryptBackup,
  encryptBackup,
  newDataKey,
  readBackupHeader,
  unlockBackupKey,
  verifyDatabaseCopy,
  wrapKey,
  type BackupHeader
} from '../src/lib/backup-format'
import { normalizeRecoveryCode } from '../src/lib/secret-hash'
import { selectToKeep } from '../src/lib/backup-retention'
import { dateFromName } from '../src/lib/backup-names'

const CODE = 'CHENT-AAAAA-BBBBB-CCCCC'
const NORMALIZED = normalizeRecoveryCode(CODE)!

describe('retención: 14 diarios, 8 semanales, 12 mensuales', () => {
  it('con un respaldo diario de 2 años se quedan unos 30', () => {
    const files = Array.from({ length: 730 }, (_, i) => {
      const date = new Date(2026, 11, 22, 10, 0)
      date.setDate(date.getDate() - i)
      return { name: `f${i}`, date }
    })
    const keep = selectToKeep(files, new Date(2026, 11, 22, 12, 0))
    // Los 14 más nuevos siempre se quedan
    for (let i = 0; i < 14; i++) expect(keep.has(`f${i}`)).toBe(true)
    expect(keep.size).toBeGreaterThanOrEqual(26)
    expect(keep.size).toBeLessThanOrEqual(34)
    // El más viejo que se queda es de hace unos 12 meses, no de hace 2 años
    const oldest = Math.max(...[...keep].map((n) => Number(n.slice(1))))
    expect(oldest).toBeLessThan(400)
  })

  it('de varios en el mismo día se queda el más nuevo, salvo en las últimas 48 h', () => {
    const files = [
      { name: 'tarde', date: new Date(2026, 11, 22, 18) },
      { name: 'manana', date: new Date(2026, 11, 22, 9) }
    ]
    expect([...selectToKeep(files, new Date(2027, 0, 10))]).toEqual(['tarde'])
    expect([...selectToKeep(files, new Date(2026, 11, 22, 20))].sort()).toEqual(['manana', 'tarde'])
  })
})

describe('formato .chbk', () => {
  it('abre con la contraseña o con la etiqueta, y no con otra cosa', async () => {
    const dek = newDataKey()
    const header: BackupHeader = {
      v: 1,
      app: 'chentel',
      createdAt: new Date().toISOString(),
      device: 'Taller',
      businessName: 'Prueba',
      notes: 1,
      clients: 1,
      lastFolio: 'ID-0001',
      wraps: [
        await wrapKey(dek, 'contraseña1', 'password'),
        await wrapKey(dek, NORMALIZED, 'recovery')
      ]
    }
    const file = await encryptBackup(Buffer.from('datos de la base'), dek, header)
    expect(file.subarray(0, 4).toString()).toBe('CHBK')
    expect(file.includes(Buffer.from('datos de la base'))).toBe(false)

    const h = readBackupHeader(file)
    expect(await unlockBackupKey(h, ['otra'])).toBeNull()
    const byPassword = await unlockBackupKey(h, ['contraseña1'])
    const byCode = await unlockBackupKey(h, [NORMALIZED])
    expect(byPassword?.equals(dek)).toBe(true)
    expect(byCode?.equals(dek)).toBe(true)
    expect((await decryptBackup(file, dek)).toString()).toBe('datos de la base')
  })

  it('si alguien cambia el encabezado (por ejemplo, el número de notas), no abre', async () => {
    const dek = newDataKey()
    const header: BackupHeader = {
      v: 1,
      app: 'chentel',
      createdAt: '2026-12-22T00:00:00.000Z',
      device: 'Taller',
      businessName: 'Prueba',
      notes: 10,
      clients: 1,
      lastFolio: null,
      wraps: []
    }
    const file = await encryptBackup(Buffer.from('x'), dek, header)
    const tampered = Buffer.from(
      file.toString('latin1').replace('"notes":10', '"notes":99'),
      'latin1'
    )
    await expect(decryptBackup(tampered, dek)).rejects.toThrow(/dañado/)
  })
})

describe('respaldos en el servidor', () => {
  let t: TestServer
  const folder = (): string => path.join(t.dir, 'respaldos')
  // Del más viejo al más nuevo (mismo orden que usa el servidor)
  const files = (): string[] =>
    fs
      .readdirSync(folder())
      .filter((f) => f.endsWith('.chbk'))
      .sort((a, b) => (dateFromName(a)?.getTime() ?? 0) - (dateFromName(b)?.getTime() ?? 0))

  beforeAll(async () => {
    t = await startTestServer()
    await t.req('POST', '/api/clients', { name: 'Respaldo Uno', phone: '0000005001' })
  })
  afterAll(async () => {
    await t?.close()
  })

  it('la configuración inicial valida la contraseña (mínimo 8) sin guardar nada', async () => {
    const r = await t.req<{ error: string }>('POST', '/api/setup/init', {
      businessName: 'Taller',
      pin: '1234',
      firstFolio: 1,
      recoveryCode: CODE,
      backup: { password: 'corta' }
    })
    expect(r.status).toBe(400)
    expect(r.data.error).toContain('8')
    expect((await t.req<{ setupDone: boolean }>('GET', '/api/setup/status')).data.setupDone).toBe(
      false
    )
  })

  it('la configuración inicial con respaldo hace el primero y lo verifica', async () => {
    const r = await t.req('POST', '/api/setup/init', {
      businessName: 'Taller',
      pin: '1234',
      firstFolio: 1,
      recoveryCode: CODE,
      backup: { password: 'contraseña-segura' }
    })
    expect(r.status).toBe(201)
    expect(t.backupKeys).toHaveLength(1)
    const status = await t.req<{ configured: boolean; running: boolean }>(
      'GET',
      '/api/backup/status'
    )
    expect(status.data.configured).toBe(true)
    // El primer respaldo corre en segundo plano: "Respaldar ahora" espera al mismo
    const run = await t.req<{ ok: boolean }>('POST', '/api/backup/run')
    expect(run.data.ok).toBe(true)
    const s = await t.req<{ lastOk: { verified: boolean; notes: number }; stale: boolean }>(
      'GET',
      '/api/backup/status'
    )
    expect(s.data.lastOk.verified).toBe(true)
    expect(s.data.stale).toBe(false)
    expect(files().length).toBeGreaterThanOrEqual(1)
  })

  it('el archivo abre con la contraseña y con la etiqueta, y trae la base completa', async () => {
    const file = fs.readFileSync(path.join(folder(), files().at(-1)!))
    const header = readBackupHeader(file)
    expect(header.clients).toBe(1)
    expect(header.device).toBe('PC-PRUEBA')
    for (const secret of ['contraseña-segura', NORMALIZED]) {
      const dek = await unlockBackupKey(header, [secret])
      expect(dek).not.toBeNull()
      const copy = path.join(t.dir, 'restaurada.db')
      fs.writeFileSync(copy, await decryptBackup(file, dek!))
      const check = await verifyDatabaseCopy(copy)
      expect(check.ok && check.summary.clients).toBe(1)
    }
  })

  it('configurar otra vez o cambiar la carpeta pide el PIN', async () => {
    await t.req('POST', '/api/admin/lock')
    const r = await t.req<{ code: string }>('PUT', '/api/backup/folder', { folder: t.dir })
    expect(r.data.code).toBe('ADMIN_REQUIRED')
    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    const again = await t.req('POST', '/api/backup/setup', {
      password: 'otra-contraseña',
      recoveryCode: CODE
    })
    expect(again.status).toBe(409)
  })

  it('cambiar la contraseña: los respaldos nuevos abren con la nueva, los viejos con la vieja', async () => {
    const before = files()
    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    expect(
      (await t.req('POST', '/api/backup/password', { password: 'nueva-contraseña' })).status
    ).toBe(200)
    await new Promise((r) => setTimeout(r, 1100))
    await t.req('POST', '/api/backup/run')
    const newest = files().at(-1)!
    expect(before).not.toContain(newest)
    const h = readBackupHeader(fs.readFileSync(path.join(folder(), newest)))
    expect(await unlockBackupKey(h, ['nueva-contraseña'])).not.toBeNull()
    expect(await unlockBackupKey(h, ['contraseña-segura'])).toBeNull()
    const old = readBackupHeader(fs.readFileSync(path.join(folder(), before[0])))
    expect(await unlockBackupKey(old, ['contraseña-segura'])).not.toBeNull()
  })

  it('etiqueta nueva: cambia el código del PIN y de los respaldos nuevos', async () => {
    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    const r = await t.req<{ code: string }>('POST', '/api/backup/new-recovery')
    expect(r.data.code).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/)
    await t.req('POST', '/api/admin/lock')
    expect(
      (await t.req('POST', '/api/admin/recover', { recoveryCode: CODE, pin: '1111' })).status
    ).toBe(403)
    expect(
      (await t.req('POST', '/api/admin/recover', { recoveryCode: r.data.code, pin: '1234' })).status
    ).toBe(200)
    await new Promise((res) => setTimeout(res, 1100))
    await t.req('POST', '/api/backup/run')
    const h = readBackupHeader(fs.readFileSync(path.join(folder(), files().at(-1)!)))
    expect(await unlockBackupKey(h, [normalizeRecoveryCode(r.data.code)!])).not.toBeNull()
  })

  it('si esta PC pierde la llave guardada, se recupera con la contraseña', async () => {
    const { setDataKey } = await import('../src/services/backup')
    setDataKey(null)
    const s = await t.req<{ keyReady: boolean }>('GET', '/api/backup/status')
    expect(s.data.keyReady).toBe(false)
    const run = await t.req<{ code: string }>('POST', '/api/backup/run')
    expect(run.data.code).toBe('BACKUP_NOT_READY')
    await t.req('POST', '/api/admin/unlock', { pin: '1234' })
    const wrong = await t.req<{ error: string }>('POST', '/api/backup/unlock', {
      secret: 'no-es-esta'
    })
    expect(wrong.status).toBe(400)
    const before = t.backupKeys.length
    const ok = await t.req<{ backup: { ok: boolean } }>('POST', '/api/backup/unlock', {
      secret: 'nueva-contraseña'
    })
    expect(ok.status).toBe(200)
    expect(ok.data.backup.ok).toBe(true)
    // La llave se vuelve a guardar en la PC
    expect(t.backupKeys.length).toBe(before + 1)
    expect((await t.req<{ keyReady: boolean }>('GET', '/api/backup/status')).data.keyReady).toBe(
      true
    )
  })

  it('/backup/latest entrega el más nuevo ya cifrado y la copia de la otra PC queda registrada', async () => {
    const latest = await t.raw('GET', '/api/backup/latest')
    expect(latest.status).toBe(200)
    expect(latest.headers.get('x-backup-name')).toBe(files().at(-1))
    expect(
      Buffer.from(await latest.arrayBuffer())
        .subarray(0, 4)
        .toString()
    ).toBe('CHBK')
    await t.req('POST', '/api/backup/remote-copy', { file: files().at(-1), sizeBytes: 10 })
    const s = await t.req<{ remoteCopy: { device: string } }>('GET', '/api/backup/status')
    expect(s.data.remoteCopy.device).toBe('PC-PRUEBA')
  })
})

describe('nombres de respaldo', () => {
  it('el sufijo -2 ordena después del original', () => {
    const a = dateFromName('chentel-2026-12-22_141337.chbk')!
    const b = dateFromName('chentel-2026-12-22_141337-2.chbk')!
    expect(b.getTime()).toBeGreaterThan(a.getTime())
    expect(dateFromName('../otra-cosa.chbk')).toBeNull()
  })
})
