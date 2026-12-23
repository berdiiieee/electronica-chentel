// Dos PCs en la misma Mac: principal ("Taller") y secundaria ("Mostrador").
//   npx electron-vite build && node scripts/e2e/dos-pcs.mjs
// 1. Enlazar con el código  2. Nota en la secundaria → aparece sola en la principal
// 3. Apagón de la principal → aviso y campos desactivados  4. Vuelve → se reconecta sola
// 5. Desenlazar → la secundaria muestra "Esta PC fue desenlazada"  6. Revisión de red
// Usa una copia de .dev-data/chentel.db o de E2E_DB (sin WhatsApp) y carpetas temporales.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { SOURCE_DB, launchApp, sleep } from './app.mjs'

const LAN_PORT = process.env.LAN_PORT ?? '47890'
const DISCOVERY_PORT = process.env.DISCOVERY_PORT ?? '47891'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chentel-2pcs-'))
const SHOTS = process.env.SHOTS ?? path.join(tmp, 'capturas')
fs.mkdirSync(SHOTS, { recursive: true })

const pData = path.join(tmp, 'principal-datos')
const sData = path.join(tmp, 'secundaria-datos')
fs.mkdirSync(pData, { recursive: true })
fs.mkdirSync(sData, { recursive: true })
fs.copyFileSync(SOURCE_DB, path.join(pData, 'chentel.db'))
fs.writeFileSync(
  path.join(pData, 'config.json'),
  JSON.stringify({ mode: 'principal', deviceName: 'Taller' })
)

const env = { CHENTEL_LAN_PORT: LAN_PORT, CHENTEL_DISCOVERY_PORT: DISCOVERY_PORT }
const principalOpts = {
  name: 'principal',
  dataDir: pData,
  userData: path.join(tmp, 'principal-electron'),
  cdpPort: 9333,
  shots: SHOTS,
  env
}

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

function lanGet(urlPath) {
  return new Promise((resolve, reject) => {
    https
      .get(
        { host: '127.0.0.1', port: Number(LAN_PORT), path: urlPath, rejectUnauthorized: false },
        (res) => {
          res.resume()
          resolve(res.statusCode)
        }
      )
      .on('error', reject)
  })
}

function descendants(pid) {
  const out = [pid]
  try {
    for (const c of execFileSync('pgrep', ['-P', String(pid)])
      .toString()
      .trim()
      .split('\n')) {
      if (c) out.push(...descendants(Number(c)))
    }
  } catch {
    // sin hijos
  }
  return out
}

/** Espera a que el canal de red de la principal ya no responda (se cerró). */
async function waitPrincipalDown() {
  for (let i = 0; i < 40; i++) {
    try {
      await lanGet('/api/health')
      await sleep(250)
    } catch {
      break
    }
  }
}

async function typePin(app, pin) {
  await app.waitFor(`document.body.innerText.includes('PIN del encargado')`, 'teclado del PIN')
  for (const d of pin) await app.key(d)
}

let P = await launchApp(principalOpts)
const S = await launchApp({
  name: 'secundaria',
  dataDir: sData,
  userData: path.join(tmp, 'secundaria-electron'),
  cdpPort: 9334,
  shots: SHOTS,
  env: { CHENTEL_DISCOVERY_PORT: DISCOVERY_PORT }
})

let failed = false
try {
  // 1. Enlazar
  await P.waitFor(`document.body.innerText.includes('Nueva nota')`, 'principal lista', 30000)
  // PCs enlazadas es del encargado: se abre con el PIN y luego se elige la sección
  await P.js(`location.hash = '#/settings'`)
  await P.waitFor(`document.body.innerText.includes('Abrir con PIN')`, 'opciones del encargado')
  await P.clickText('Abrir con PIN')
  await typePin(P, '1234')
  await P.waitFor(`document.body.innerText.includes('se cierra en')`, 'abierto')
  await P.clickText('PCs enlazadas', 'nav button')
  await P.waitFor(`document.body.innerText.includes('Enlazar otra PC')`, 'tarjeta PCs enlazadas')
  await P.clickText('Enlazar otra PC')
  await P.waitFor(`!!document.querySelector('[aria-label^="Código "]')`, 'código de enlace')
  const code = await P.js(
    `document.querySelector('[aria-label^="Código "]').textContent.replace(/\\D/g, '')`
  )
  check(/^\d{6}$/.test(code), `la principal muestra el código (${code})`)
  await P.shot('1-codigo')

  await S.waitFor(
    `document.body.innerText.includes('¿Qué hace esta computadora?')`,
    'asistente en la secundaria'
  )
  await S.shot('1-asistente')
  await S.clickText('Esta PC se conecta a la principal')
  await sleep(300)
  await S.clickText('Siguiente')
  await S.waitFor(
    `[...document.querySelectorAll('button')].some(b => b.textContent.includes('Taller'))`,
    'encontró a Taller por UDP',
    10000
  )
  await S.shot('1-encontrada')
  await S.clickText('Taller')
  await S.waitFor(`!!document.querySelector('#setup-code')`, 'paso del código')
  await S.type('#setup-code', code)
  await S.clickText('Enlazar')
  await S.waitFor(`document.body.innerText.includes('Nueva nota')`, 'secundaria conectada', 20000)
  check(true, 'la secundaria se enlazó y abrió la app')
  await P.waitFor(
    `document.body.innerText.includes('Mostrador')`,
    'la principal lista a "Mostrador"'
  )
  check(true, 'la principal ya lista a "Mostrador"')
  await P.shot('1-enlazada')

  // 2. Nota en la secundaria → aparece sola en la principal
  await P.js(`location.hash = '#/notes'`)
  await sleep(1500)
  const clients = await S.api('GET', '/clients?q=fernanda')
  const note = await S.api('POST', '/service-notes', {
    clientId: clients.data[0].id,
    items: [{ deviceType: 'tele', brand: 'LG', defect: 'No enciende' }],
    sendWhatsApp: false
  })
  check(note.status === 201, `nota creada desde la secundaria (${note.data.ticketNumber})`)
  await P.waitFor(
    `document.body.innerText.includes(${JSON.stringify(note.data.ticketNumber)})`,
    'la nota aparece sola en la principal',
    5000
  )
  check(true, 'la nota apareció sola en la principal')
  await P.shot('2-nota-en-vivo')
  const audit = await P.api('GET', '/settings/audit?limit=20')
  check(
    audit.data.some((e) => e.device === 'Mostrador'),
    'el historial registra acciones de "Mostrador"'
  )

  // 3. Apagón de la principal
  await S.js(`location.hash = '#/notes'`)
  await sleep(800)
  await P.kill()
  await S.waitFor(
    `document.body.innerText.includes('Sin conexión con la PC principal')`,
    'aviso de sin conexión',
    15000
  )
  check(
    await S.js(`document.querySelector('fieldset[aria-busy="true"]')?.disabled === true`),
    'aviso fijo y campos desactivados'
  )
  await S.shot('3-sin-conexion')

  // 4. La principal vuelve → la secundaria se reconecta sola
  for (let i = 0; i < 40; i++) {
    try {
      await lanGet('/api/health')
      await sleep(250)
    } catch {
      break
    }
  }
  // 4a. La principal vuelve con OTRA versión → la secundaria no trabaja y lo dice
  P = await launchApp({ ...principalOpts, env: { ...env, CHENTEL_E2E_FAKE_VERSION: '9.9.9' } })
  await S.waitFor(
    `document.body.innerText.includes('Las dos PCs tienen versiones distintas')`,
    'pantalla de versiones distintas',
    30000
  )
  check(
    await S.js(`document.body.innerText.includes('Principal: 9.9.9')`),
    'la secundaria avisa que las versiones son distintas (principal 9.9.9)'
  )
  check(
    await S.js(
      `document.body.innerText.includes('versión más vieja que la PC principal (Taller)') && document.body.innerText.includes('En desarrollo no se buscan versiones nuevas')`
    ),
    'la secundaria quedó atrás: dice que se actualiza esta PC'
  )
  await S.shot('4a-versiones-distintas')
  await P.close()
  await waitPrincipalDown()

  // 4a'. La principal vuelve con una versión MÁS VIEJA → hay que actualizar la principal
  P = await launchApp({ ...principalOpts, env: { ...env, CHENTEL_E2E_FAKE_VERSION: '0.0.1' } })
  await S.waitFor(
    `document.body.innerText.includes('Principal: 0.0.1')`,
    'versiones distintas (principal 0.0.1)',
    30000
  )
  check(
    await S.js(
      `document.body.innerText.includes('versión más nueva que la PC principal (Taller)') && document.body.innerText.includes('Actualiza la PC Taller') && !document.body.innerText.includes('Actualizar esta PC')`
    ),
    'la secundaria va adelante: dice que se actualice la PC Taller'
  )
  await S.shot('4a-principal-atras')
  await P.close()
  await waitPrincipalDown()

  // 4b. La principal vuelve con la misma versión → la secundaria se reconecta sola
  P = await launchApp(principalOpts)
  await S.waitFor(
    `!document.body.innerText.includes('Sin conexión con la PC principal') && !document.body.innerText.includes('versiones distintas')`,
    'reconexión',
    25000
  )
  check(
    await S.js(`document.querySelector('fieldset')?.disabled === false`),
    'la secundaria se reconectó sola'
  )
  await S.shot('4-reconectada')

  // 5. Desenlazar desde la principal
  await P.waitFor(
    `document.body.innerText.includes('Nueva nota')`,
    'principal lista otra vez',
    30000
  )
  check((await P.api('POST', '/admin/unlock', { pin: '1234' })).ok, 'PIN aceptado en la principal')

  // 4b. Respaldos: la principal respalda y la secundaria guarda su copia
  const setup = await P.api('POST', '/backup/setup', {
    password: 'contraseña-del-taller',
    recoveryCode: 'CHENT-AAAAA-BBBBB-CCCCC'
  })
  check(setup.status === 201, 'respaldos activados en la principal')
  // En la secundaria, Respaldos también es del encargado
  await S.js(`location.hash = '#/settings'`)
  await S.waitFor(`document.body.innerText.includes('Abrir con PIN')`, 'opciones del encargado')
  await S.clickText('Abrir con PIN')
  await typePin(S, '1234')
  await S.waitFor(`document.body.innerText.includes('se cierra en')`, 'abierto')
  await S.clickText('Respaldos', 'nav button')
  await S.waitFor(
    `document.body.innerText.includes('Esta PC guarda una copia cada día')`,
    'tarjeta de respaldos en la secundaria'
  )
  await S.clickText('Copiar ahora')
  await S.waitFor(
    `document.body.innerText.includes('Copia guardada en esta PC')`,
    'copia en la secundaria',
    20000
  )
  const copies = fs.readdirSync(path.join(sData, 'respaldos')).filter((f) => f.endsWith('.chbk'))
  check(copies.length === 1, `la secundaria guardó su copia (${copies[0]})`)
  await S.waitFor(
    `!document.body.innerText.match(/Copia en esta PC\\s*Todavía no hay/)`,
    'fecha de la copia en pantalla'
  )
  await S.shot('4b-copia')
  const status = await P.api('GET', '/backup/status')
  check(
    status.data.remoteCopy?.device === 'Mostrador',
    'la principal sabe que Mostrador tiene copia'
  )

  const devices = await P.api('GET', '/devices')
  const mostrador = devices.data.devices.find((d) => d.name === 'Mostrador')
  check(
    (await P.api('DELETE', `/devices/${mostrador.id}`)).ok,
    'la principal desenlazó a "Mostrador"'
  )
  await S.waitFor(
    `document.body.innerText.includes('Esta PC fue desenlazada')`,
    'aviso de desenlazada',
    15000
  )
  check(true, 'la secundaria muestra "Esta PC fue desenlazada"')
  await S.shot('5-desenlazada')

  // 6. Red
  check(
    (await lanGet('/api/service-notes')) === 401,
    `sin llave, el canal de red responde 401 (puerto ${LAN_PORT})`
  )
  const pids = descendants(P.pid)
  let listening = ''
  try {
    listening = execFileSync('lsof', [
      '-nP',
      '-a',
      '-iTCP',
      '-sTCP:LISTEN',
      '-p',
      pids.join(',')
    ]).toString()
  } catch (e) {
    listening = e.stdout?.toString() ?? ''
  }
  console.log('Puertos abiertos por la principal:\n' + listening)
  let udp = ''
  try {
    udp = execFileSync('lsof', ['-nP', '-a', '-iUDP', '-p', pids.join(',')]).toString()
  } catch (e) {
    udp = e.stdout?.toString() ?? ''
  }
  console.log('UDP de la principal:\n' + udp)
} catch (e) {
  failed = true
  console.log('ERROR EN EL FLUJO:', e)
  console.log('--- registro principal ---\n' + P.appLog().slice(-3000))
  console.log('--- registro secundaria ---\n' + S.appLog().slice(-3000))
}

const closedS = await S.close()
const closedP = await P.close()
if (!closedS || !closedP) {
  failed = true
  console.log('ALGUNA APP NO CERRÓ SOLA: se forzó el cierre')
}
console.log('capturas en:', SHOTS)
process.exit(failed ? 1 : 0)
