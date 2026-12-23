// Respaldos de punta a punta en la Mac (Revisión 3):
//   npx electron-vite build && node scripts/e2e/respaldo-restaurar.mjs
// 1. PC principal sin respaldos → aviso → activarlos en Configuración (PIN + etiqueta)
// 2. Respaldar ahora → un cliente nuevo → Restaurar el respaldo → el cliente nuevo ya no está
// 3. "Se descompone la PC": carpeta de datos NUEVA y vacía → asistente → Recuperar desde un
//    respaldo con la etiqueta → todo regresa (clientes, notas, folio, PIN, respaldos andando)
// Usa una copia de .dev-data/chentel.db o de E2E_DB (sin WhatsApp) y carpetas temporales.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SOURCE_DB, launchApp, sleep } from './app.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chentel-respaldo-'))
const SHOTS = process.env.SHOTS ?? path.join(tmp, 'capturas')
fs.mkdirSync(SHOTS, { recursive: true })
const env = {
  CHENTEL_LAN_PORT: process.env.LAN_PORT ?? '47890',
  CHENTEL_DISCOVERY_PORT: process.env.DISCOVERY_PORT ?? '47891'
}
const CODE = 'CHENT-AAAAA-BBBBB-CCCCC' // la etiqueta de `npm run db:seed`
const PASSWORD = 'contraseña-del-taller'

const oldData = path.join(tmp, 'pc-vieja')
const newData = path.join(tmp, 'pc-nueva')
fs.mkdirSync(oldData, { recursive: true })
fs.mkdirSync(newData, { recursive: true })
fs.copyFileSync(SOURCE_DB, path.join(oldData, 'chentel.db'))
fs.writeFileSync(
  path.join(oldData, 'config.json'),
  JSON.stringify({ mode: 'principal', deviceName: 'Taller' })
)
const backupFolder = path.join(oldData, 'respaldos')

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}
const has = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`

async function typePin(app, pin) {
  await app.waitFor(has('PIN del encargado'), 'teclado del PIN')
  await sleep(300)
  for (const d of pin) await app.key(d)
}

async function counts(app) {
  const [notes, clients] = await Promise.all([
    app.api('GET', '/service-notes?limit=500'),
    app.api('GET', '/clients?limit=500')
  ])
  const list = (d) => (Array.isArray(d) ? d : (d.items ?? d.notes ?? d.clients ?? []))
  return { notes: list(notes.data).length, clients: list(clients.data).map((c) => c.name) }
}

let failed = false
let A
let B
try {
  /* ---------------- PC vieja ---------------- */
  A = await launchApp({
    name: 'vieja',
    dataDir: oldData,
    userData: path.join(tmp, 'vieja-electron'),
    cdpPort: 9333,
    shots: SHOTS,
    env
  })
  await A.waitFor(has('Nueva nota'), 'la app abre', 30000)
  await A.waitFor(has('Los respaldos no están activados'), 'aviso de respaldos', 15000)
  check(true, 'avisa arriba que los respaldos no están activados')
  await A.shot('1-aviso')

  await A.clickText('Ver respaldos')
  // Respaldos es del encargado: la sección pide el PIN antes de mostrarse
  await A.waitFor(has('Es una opción del encargado'), 'sección cerrada con PIN')
  await A.js(
    `[...document.querySelectorAll('main button')].find(b => b.textContent.includes('Abrir con PIN'))?.click()`
  )
  await typePin(A, '1234')
  await A.waitFor(`!!document.querySelector('#backup-pass')`, 'formulario de respaldos')
  await A.type('#backup-pass', PASSWORD)
  await A.type('#backup-pass2', PASSWORD)
  await A.type('#backup-code', 'CHENT-AAAAA-BBBBB-CCCCX')
  await A.clickText('Activar respaldos')
  await A.waitFor(has('no coincide con la etiqueta'), 'rechaza un código equivocado', 15000)
  check(true, 'un código que no es el de la etiqueta se rechaza')
  await A.js(
    `(() => { const i = document.querySelector('#backup-code'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`
  )
  await A.type('#backup-code', CODE.toLowerCase().replaceAll('-', ' '))
  await A.clickText('Activar respaldos')
  await A.waitFor(has('Los respaldos están al día'), 'respaldos activados', 30000)
  check(true, 'respaldos activados con la etiqueta (sin guiones y en minúsculas también sirve)')
  await A.waitFor(`!${has('Los respaldos no están activados')}`, 'el aviso se quita')
  check(true, 'el aviso de arriba se quitó')
  await A.shot('2-activados')

  // Un cliente que SÍ queda en el respaldo
  await A.api('POST', '/clients', { name: 'Antes Del Respaldo', phone: '0000009101' })
  await A.clickText('Respaldar ahora')
  await A.waitFor(has('Respaldo hecho y revisado'), 'respaldo manual', 30000)
  check(true, 'Respaldar ahora: hecho y revisado')
  const files = fs.readdirSync(backupFolder).filter((f) => f.endsWith('.chbk'))
  check(files.length >= 2, `hay ${files.length} archivos .chbk en la carpeta`)
  const raw = fs.readFileSync(path.join(backupFolder, files.sort().at(-1)))
  check(
    !raw.includes(Buffer.from('Antes Del Respaldo')) && !raw.includes(Buffer.from('SQLite format')),
    'el archivo va cifrado (no se lee el nombre del cliente ni la base)'
  )
  const before = await counts(A)

  // Uno que NO está en el respaldo: al restaurar debe desaparecer
  await A.api('POST', '/clients', { name: 'Despues Del Respaldo', phone: '0000009102' })
  await sleep(500)
  await A.clickText('Restaurar…')
  await A.waitFor(has('Respaldos en la carpeta'), 'lista de respaldos', 15000)
  await A.shot('3-lista')
  await A.js(`[...document.querySelectorAll('[role=dialog] li button')][0].click()`)
  await A.waitFor(`!!document.querySelector('#restore-secret')`, 'pide la contraseña')
  await A.type('#restore-secret', 'no-es-la-contraseña')
  await A.clickText('Abrir respaldo')
  await A.waitFor(
    `!!document.querySelector('[role=dialog] [role=alert]')`,
    'error de contraseña',
    20000
  )
  check(
    true,
    `contraseña equivocada: "${await A.js(`document.querySelector('[role=dialog] [role=alert]').innerText`)}"`
  )
  await A.js(
    `(() => { const i = document.querySelector('#restore-secret'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`
  )
  await A.type('#restore-secret', PASSWORD)
  await A.clickText('Abrir respaldo')
  await A.waitFor(has('El respaldo se abrió y está completo'), 'respaldo abierto', 30000)
  await A.shot('4-confirmar')
  await A.clickText('Sí, restaurar este respaldo')
  await A.waitFor(has('Respaldo restaurado'), 'restaurado', 60000)
  await A.waitFor(
    `window.chentel.getConnection().then(c => c.status === 'ready')`,
    'el sistema vuelve',
    60000
  )
  const restored = await counts(A)
  check(restored.clients.includes('Antes Del Respaldo'), 'el cliente de antes del respaldo sigue')
  check(!restored.clients.includes('Despues Del Respaldo'), 'el cliente de después ya no está')
  const kept = fs.readdirSync(path.join(oldData, 'antes-de-restaurar'))
  check(kept.length === 1, `la información anterior quedó guardada aparte (${kept[0]})`)
  await sleep(1500)
  // El historial es del encargado
  check((await A.api('POST', '/admin/unlock', { pin: '1234' })).ok, 'PIN para ver el historial')
  const audit = await A.api('GET', '/settings/audit?limit=20')
  check(
    audit.data.some((e) => e.action === 'backup-restore'),
    'el historial registra "Restauró un respaldo"'
  )
  // El respaldo más nuevo para la PC nueva (después de restaurar: trae a "Antes")
  await A.api('POST', '/backup/run')
  if (!(await A.close())) throw new Error('La PC vieja no cerró sola')
  A = null

  /* ---------------- PC nueva ---------------- */
  const newest = fs
    .readdirSync(backupFolder)
    .filter((f) => f.endsWith('.chbk'))
    .sort()
    .at(-1)
  B = await launchApp({
    name: 'nueva',
    dataDir: newData,
    userData: path.join(tmp, 'nueva-electron'),
    cdpPort: 9334,
    shots: SHOTS,
    env: { ...env, CHENTEL_E2E_PICK_FILE: path.join(backupFolder, newest) }
  })
  await B.waitFor(has('¿Qué hace esta computadora?'), 'asistente en la PC nueva', 30000)
  await B.clickText('Recuperar desde un respaldo')
  await B.clickText('Elegir el archivo del respaldo')
  await B.waitFor(`!!document.querySelector('#restore-secret')`, 'resumen del respaldo')
  check(await B.js(has('Taller')), 'muestra de qué PC es el respaldo')
  await B.type('#restore-secret', CODE.toLowerCase())
  await B.clickText('Abrir respaldo')
  await B.waitFor(has('El respaldo se abrió y está completo'), 'abre con la etiqueta', 30000)
  check(true, 'el respaldo abre con el código de la etiqueta')
  await B.shot('5-pc-nueva')
  await B.clickText('Recuperar la información')
  await B.waitFor(has('Nueva nota'), 'la app abre con la información', 60000)
  check(true, 'la PC nueva quedó como principal con la información')
  const after = await counts(B)
  check(
    after.notes === before.notes && after.clients.length === restored.clients.length,
    `regresaron ${after.notes} notas y ${after.clients.length} clientes`
  )
  check(after.clients.includes('Antes Del Respaldo'), 'está el cliente del respaldo')
  check((await B.api('POST', '/admin/unlock', { pin: '1234' })).ok, 'el PIN del respaldo funciona')
  const status = await B.api('GET', '/backup/status')
  check(
    status.data.configured && status.data.keyReady,
    'los respaldos siguen andando en la PC nueva'
  )
  const run = await B.api('POST', '/backup/run')
  const last = (await B.api('GET', '/backup/status')).data.lastOk
  check(
    run.data.ok && last.file === run.data.file && last.verified,
    'la PC nueva ya hace respaldos revisados'
  )
  const config = JSON.parse(fs.readFileSync(path.join(newData, 'config.json'), 'utf8'))
  check(
    config.mode === 'principal' && config.deviceName === 'Taller',
    'quedó como principal "Taller"'
  )
  await B.js(`location.hash = '#/settings'`)
  await sleep(1500)
  await B.shot('6-pc-nueva-config')
} catch (e) {
  failed = true
  console.log('ERROR EN EL FLUJO:', e)
}
for (const app of [A, B]) {
  if (app && !(await app.close())) {
    failed = true
    console.log('LA APP NO CERRÓ SOLA: se forzó el cierre')
  }
}
if (process.env.SHOW_LOG || failed) {
  for (const app of [A, B]) if (app) console.log('--- registro ---\n' + app.appLog().slice(-4000))
}
console.log('capturas en:', SHOTS)
process.exit(failed ? 1 : 0)
