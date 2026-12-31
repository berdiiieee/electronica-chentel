// Prueba de punta a punta: abre la app real con la ventana invisible y la maneja
// por el protocolo de depuración de Chromium (CDP). No necesita Playwright.
//
// Uso (después de `npx electron-vite build`):
//   node scripts/e2e/driver.mjs scripts/e2e/flujos/a1-papelera.mjs
//
// Variables opcionales:
//   DATA_DIR     carpeta de datos. Si no se da, se usa una copia temporal de
//                .dev-data/chentel.db SIN la sesión de WhatsApp (nunca manda mensajes).
//   E2E_DB       base que se copia en lugar de .dev-data/chentel.db (por ejemplo, una recién
//                sembrada si en .dev-data cambiaron el PIN). También la usan dos-pcs y respaldo-restaurar.
//   USER_DATA    carpeta de Electron (--user-data-dir). Una distinta por instancia
//                permite abrir dos copias a la vez (el candado de instancia única es por carpeta).
//   SHOTS        carpeta de capturas (por defecto, una temporal que se imprime al final).
//   CDP_PORT     puerto de depuración (9333). Usa otro para la segunda instancia.
//   PACKAGED_BIN binario de la app empacada (dist/...). Prueba la app tal cual se instala:
//                la ventana sí se ve y los datos van a USER_DATA/data.
//   SHOW_LOG=1   imprime el final del registro de la app.
//   MODE         'principal' (por defecto: la copia temporal arranca como PC principal "Taller"),
//                'setup' (sin config.json: aparece el asistente) o 'keep' (no toca config.json).
//   LAN_PORT / DISCOVERY_PORT  puertos de red de la principal (47890 / 47891 por defecto, para no
//                chocar con una app abierta).
//
// Para dos instancias a la vez (principal + secundaria) usa scripts/e2e/dos-pcs.mjs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SOURCE_DB, launchApp } from './app.mjs'

const STEPS = process.argv[2] ?? process.env.STEPS
if (!STEPS) {
  console.error('Falta el archivo de pasos: node scripts/e2e/driver.mjs <flujo.mjs>')
  process.exit(1)
}
const PKG = process.env.PACKAGED_BIN
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chentel-e2e-'))
const SHOTS = process.env.SHOTS ?? path.join(tmp, 'capturas')
fs.mkdirSync(SHOTS, { recursive: true })

let DATA_DIR = process.env.DATA_DIR
if (!PKG && !DATA_DIR) {
  DATA_DIR = path.join(tmp, 'datos')
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (fs.existsSync(SOURCE_DB)) fs.copyFileSync(SOURCE_DB, path.join(DATA_DIR, 'chentel.db'))
}
const MODE = process.env.MODE ?? 'principal'
if (DATA_DIR && MODE === 'principal' && !fs.existsSync(path.join(DATA_DIR, 'config.json'))) {
  fs.writeFileSync(
    path.join(DATA_DIR, 'config.json'),
    JSON.stringify({ mode: 'principal', deviceName: 'Taller' })
  )
}

// La liga de WhatsApp Web se guarda aquí: nunca se abre el navegador
process.env.CHENTEL_E2E_PICK_OPEN ??= path.join(tmp, 'whatsapp-web.txt')

const app = await launchApp({
  userData: process.env.USER_DATA ?? path.join(tmp, 'electron'),
  cdpPort: Number(process.env.CDP_PORT ?? 9333),
  shots: SHOTS,
  dataDir: DATA_DIR,
  packagedBin: PKG,
  env: {
    CHENTEL_LAN_PORT: process.env.LAN_PORT ?? '47890',
    CHENTEL_DISCOVERY_PORT: process.env.DISCOVERY_PORT ?? '47891'
  }
})

let failed = false
try {
  const steps = (await import(path.resolve(STEPS))).default
  await steps(app)
} catch (e) {
  failed = true
  console.log('ERROR EN EL FLUJO:', e)
}

// Cierre normal (como cerrar la ventana); si no cierra en 15 s, se fuerza y se avisa
if (!(await app.close())) {
  failed = true
  console.log('LA APP NO CERRÓ SOLA: se forzó el cierre')
}
if (process.env.SHOW_LOG) console.log('--- registro de la app ---\n' + app.appLog().slice(-4000))
console.log('capturas en:', SHOTS)
process.exit(failed ? 1 : 0)
