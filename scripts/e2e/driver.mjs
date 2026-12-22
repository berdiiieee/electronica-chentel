// Prueba de punta a punta: abre la app real con la ventana invisible y la maneja
// por el protocolo de depuración de Chromium (CDP). No necesita Playwright.
//
// Uso (después de `npx electron-vite build`):
//   node scripts/e2e/driver.mjs scripts/e2e/flujos/a1-papelera.mjs
//
// Variables opcionales:
//   DATA_DIR     carpeta de datos. Si no se da, se usa una copia temporal de
//                .dev-data/chentel.db SIN la sesión de WhatsApp (nunca manda mensajes).
//   USER_DATA    carpeta de Electron (--user-data-dir). Una distinta por instancia
//                permite abrir dos copias a la vez (el candado de instancia única es por carpeta).
//   SHOTS        carpeta de capturas (por defecto, una temporal que se imprime al final).
//   CDP_PORT     puerto de depuración (9333). Usa otro para la segunda instancia.
//   PACKAGED_BIN binario de la app empacada (dist/...). Prueba la app tal cual se instala:
//                la ventana sí se ve y los datos van a USER_DATA/data.
//   SHOW_LOG=1   imprime el final del registro de la app.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const STEPS = process.argv[2] ?? process.env.STEPS
if (!STEPS) {
  console.error('Falta el archivo de pasos: node scripts/e2e/driver.mjs <flujo.mjs>')
  process.exit(1)
}
const PORT = Number(process.env.CDP_PORT ?? 9333)
const PKG = process.env.PACKAGED_BIN
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chentel-e2e-'))
const SHOTS = process.env.SHOTS ?? path.join(tmp, 'capturas')
fs.mkdirSync(SHOTS, { recursive: true })
const USER_DATA = process.env.USER_DATA ?? path.join(tmp, 'electron')

let DATA_DIR = process.env.DATA_DIR
if (!PKG && !DATA_DIR) {
  DATA_DIR = path.join(tmp, 'datos')
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const devDb = path.join(APP, '.dev-data', 'chentel.db')
  if (fs.existsSync(devDb)) fs.copyFileSync(devDb, path.join(DATA_DIR, 'chentel.db'))
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Binario real de Electron (no el script envoltorio de npm), para poder cerrarlo bien
const bin = PKG ?? createRequire(path.join(APP, 'package.json'))('electron')
const args = PKG
  ? [`--user-data-dir=${USER_DATA}`, `--remote-debugging-port=${PORT}`]
  : [APP, `--user-data-dir=${USER_DATA}`, `--remote-debugging-port=${PORT}`]
const env = { ...process.env }
if (!PKG) Object.assign(env, { CHENTEL_E2E: '1', CHENTEL_DATA_DIR: DATA_DIR })
const child = spawn(bin, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
let appLog = ''
child.stdout.on('data', (d) => (appLog += d))
child.stderr.on('data', (d) => (appLog += d))

async function findPage() {
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      const page = list.find((t) => t.type === 'page' && t.url.includes('index.html'))
      if (page) return page
    } catch {
      // todavía no abre
    }
    await sleep(200)
  }
  child.kill('SIGKILL')
  throw new Error('No apareció la ventana\n' + appLog)
}

const page = await findPage()
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const pending = new Map()
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
  }
})
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const i = ++id
    pending.set(i, (m) =>
      m.error ? reject(new Error(method + ': ' + m.error.message)) : resolve(m.result)
    )
    ws.send(JSON.stringify({ id: i, method, params }))
  })

const KEYS = { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38, Backspace: 8, Tab: 9, F2: 113 }

/** Lo que recibe cada flujo */
const ctx = {
  sleep,
  dataDir: DATA_DIR,
  userData: USER_DATA,
  pid: child.pid,
  appLog: () => appLog,
  /** Evalúa JS en la ventana y devuelve el valor (espera promesas) */
  js: async (expr) => {
    const r = await send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true
    })
    if (r.exceptionDetails) {
      throw new Error(
        'JS: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      )
    }
    return r.result.value
  },
  /** Pide algo al servidor por el mismo puente que usa la interfaz (body en texto JSON) */
  api: (method, apiPath, body) =>
    ctx.js(
      `window.chentel.request(${JSON.stringify(method)}, ${JSON.stringify(apiPath)}, ${
        body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))
      })`
    ),
  shot: async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' })
    const file = path.join(SHOTS, name + '.png')
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'))
    console.log('captura:', file)
  },
  /** Escribe en un campo letra por letra (la ventana invisible necesita insertText) */
  type: async (selector, text) => {
    await ctx.js(`document.querySelector(${JSON.stringify(selector)}).focus()`)
    for (const ch of text) {
      await send('Input.insertText', { text: ch })
      await sleep(12)
    }
  },
  /** Tecla con modificadores CDP: 1 Alt, 2 Ctrl, 4 Meta, 8 Shift */
  key: async (key, modifiers = 0) => {
    const code = KEYS[key] ?? key.charCodeAt(0)
    const base = {
      key,
      code: key,
      windowsVirtualKeyCode: code,
      nativeVirtualKeyCode: code,
      modifiers
    }
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
    if (key === 'Enter') await send('Input.dispatchKeyEvent', { type: 'char', text: '\r', ...base })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(120)
  },
  /** Da clic al primer elemento cuyo texto contenga `text` */
  clickText: (text, tag = 'button') =>
    ctx.js(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(tag)})]
        .filter(e => e.textContent.trim().includes(${JSON.stringify(text)}))
      if (!els.length) return 'NO ENCONTRADO: ' + ${JSON.stringify(text)}
      els[0].click(); return 'clic'
    })()`),
  text: () => ctx.js('document.body.innerText')
}

await send('Page.enable')
await send('Runtime.enable')
// La ventana invisible no tiene el foco del sistema: se emula para que lleguen las teclas
await send('Emulation.setFocusEmulationEnabled', { enabled: true })
await sleep(1500)

let failed = false
try {
  const steps = (await import(path.resolve(STEPS))).default
  await steps(ctx)
} catch (e) {
  failed = true
  console.log('ERROR EN EL FLUJO:', e)
}

// Cierre normal (como cerrar la ventana); si no cierra en 15 s, se fuerza y se avisa
child.kill('SIGTERM')
const closed = await Promise.race([
  new Promise((r) => child.once('exit', () => r(true))),
  sleep(15000).then(() => false)
])
if (!closed) {
  failed = true
  console.log('LA APP NO CERRÓ SOLA: se forzó el cierre')
  child.kill('SIGKILL')
}
if (process.env.SHOW_LOG) console.log('--- registro de la app ---\n' + appLog.slice(-4000))
console.log('capturas en:', SHOTS)
process.exit(failed ? 1 : 0)
