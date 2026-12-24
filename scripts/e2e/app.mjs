// Abre una instancia real de la app (ventana invisible) y la maneja por el
// protocolo de depuración de Chromium (CDP). Lo usan driver.mjs (una instancia)
// y dos-pcs.mjs (principal + secundaria a la vez).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
/**
 * Base que copian las pruebas: la de desarrollo, o la de E2E_DB. Las pruebas usan el PIN
 * (1234) y la etiqueta de `npm run db:seed`: si se cambiaron en .dev-data, da E2E_DB con una
 * base recién sembrada (ver docs/plan-siguiente-fase.md, trampa 14).
 */
export const SOURCE_DB = process.env.E2E_DB ?? path.join(APP, '.dev-data', 'chentel.db')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const KEYS = {
  Enter: 13,
  Escape: 27,
  ArrowDown: 40,
  ArrowUp: 38,
  ArrowLeft: 37,
  ArrowRight: 39,
  Backspace: 8,
  Delete: 46,
  Tab: 9
}
/** Código de Windows de una tecla: F1 = 112 … F12 = 123; las letras, en mayúscula */
const keyCode = (key) =>
  KEYS[key] ?? (/^F\d+$/.test(key) ? 111 + Number(key.slice(1)) : key.toUpperCase().charCodeAt(0))

/**
 * @param {object} o
 * @param {string} o.userData   carpeta --user-data-dir (una por instancia)
 * @param {number} o.cdpPort    puerto de depuración
 * @param {string} o.shots      carpeta de capturas
 * @param {string} [o.dataDir]  carpeta de datos (CHENTEL_DATA_DIR); no aplica a la empacada
 * @param {string} [o.packagedBin] binario de la app empacada
 * @param {Record<string,string>} [o.env] variables extra
 * @param {string} [o.name]     prefijo para capturas y mensajes
 */
export async function launchApp(o) {
  const bin = o.packagedBin ?? createRequire(path.join(APP, 'package.json'))('electron')
  const args = o.packagedBin
    ? [`--user-data-dir=${o.userData}`, `--remote-debugging-port=${o.cdpPort}`]
    : [APP, `--user-data-dir=${o.userData}`, `--remote-debugging-port=${o.cdpPort}`]
  const env = { ...process.env, ...(o.env ?? {}) }
  if (!o.packagedBin) Object.assign(env, { CHENTEL_E2E: '1', CHENTEL_DATA_DIR: o.dataDir })
  const child = spawn(bin, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let appLog = ''
  child.stdout.on('data', (d) => (appLog += d))
  child.stderr.on('data', (d) => (appLog += d))
  const exited = new Promise((r) => child.once('exit', () => r(true)))

  let page
  for (let i = 0; i < 150 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${o.cdpPort}/json/list`)).json()
      page = list.find((t) => t.type === 'page' && t.url.includes('index.html'))
    } catch {
      // todavía no abre
    }
    if (!page) await sleep(200)
  }
  if (!page) {
    child.kill('SIGKILL')
    throw new Error(`No apareció la ventana (${o.name ?? 'app'})\n` + appLog)
  }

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

  const prefix = o.name ? `${o.name}-` : ''
  const ctx = {
    sleep,
    dataDir: o.dataDir,
    userData: o.userData,
    pid: child.pid,
    child,
    appLog: () => appLog,
    /** Comando CDP directo (por ejemplo, Emulation.setDeviceMetricsOverride para otra pantalla) */
    cdp: send,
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
      const file = path.join(o.shots, prefix + name + '.png')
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
      const code = keyCode(key)
      const base = {
        key,
        code: key,
        windowsVirtualKeyCode: code,
        nativeVirtualKeyCode: code,
        modifiers
      }
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
      if (key === 'Enter')
        await send('Input.dispatchKeyEvent', { type: 'char', text: '\r', ...base })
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
    text: () => ctx.js('document.body.innerText'),
    /** Espera hasta que `expr` sea verdadero (o falla con `msg`) */
    waitFor: async (expr, msg, timeoutMs = 15000) => {
      const end = Date.now() + timeoutMs
      for (;;) {
        try {
          if (await ctx.js(expr)) return
        } catch {
          // la página puede estar recargando
        }
        if (Date.now() > end) throw new Error(`Tiempo agotado esperando: ${msg}`)
        await sleep(250)
      }
    },
    /** Cierre normal (como cerrar la ventana). Devuelve false si hubo que forzarlo. */
    close: async (timeoutMs = 15000) => {
      ws.close()
      child.kill('SIGTERM')
      const closed = await Promise.race([exited, sleep(timeoutMs).then(() => false)])
      if (!closed) child.kill('SIGKILL')
      return closed
    },
    /** Apagón: mata el proceso sin dejarlo cerrar en orden */
    kill: async () => {
      ws.close()
      child.kill('SIGKILL')
      await exited
    }
  }

  await send('Page.enable')
  await send('Runtime.enable')
  // La ventana invisible no tiene el foco del sistema: se emula para que lleguen las teclas
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await sleep(1500)
  return ctx
}
