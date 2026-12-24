import { app, shell, BrowserWindow, Menu, session } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { resolvePaths } from './paths'
import log, { setupLogger } from './logger'
import { AppController } from './app-controller'
import { registerApiBridge } from './api-bridge'
import { Updater } from './updater'

app.commandLine.appendSwitch('disable-gpu')
app.commandLine.appendSwitch('disable-software-rasterizer')

// Sin el menú en inglés de Electron (salía al tocar Alt) ni sus teclas: Ctrl+W cerraba el programa
// a media nota. Los atajos del programa están en renderer/src/lib/shortcuts.ts. En la Mac (solo
// para desarrollar) se queda, porque sin él no se puede copiar ni pegar
if (process.platform !== 'darwin') Menu.setApplicationMenu(null)

let mainWindow: BrowserWindow | null = null
let controller: AppController | null = null
let quitting = false

/** Solo pruebas automáticas en desarrollo: ventana invisible que se puede capturar. */
const e2e = process.env.CHENTEL_E2E === '1' && !app.isPackaged

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    title: 'Electrónica Chentel',
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      devTools: !app.isPackaged,
      ...(e2e ? { offscreen: true } : {})
    }
  })

  mainWindow.on('ready-to-show', () => {
    if (e2e) return
    // En el taller se usa a pantalla completa (monitor 1080p)
    mainWindow?.maximize()
    mainWindow?.show()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // Solo enlaces web se abren, y en el navegador del sistema
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//.test(details.url)) shell.openExternal(details.url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowed =
      is.dev &&
      process.env['ELECTRON_RENDERER_URL'] &&
      url.startsWith(process.env['ELECTRON_RENDERER_URL'])
    if (!allowed && !url.startsWith('file://')) event.preventDefault()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Una sola copia abierta: si se abre otra vez, se enfoca la ventana que ya existe
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.chentel.reparaciones')

    const paths = resolvePaths()
    setupLogger(paths.logsDir)
    log.info(`[app] Electrónica Chentel ${app.getVersion()} — datos en ${paths.dataDir}`)

    // La app no usa cámara, micrófono, ubicación ni notificaciones del navegador
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) =>
      callback(false)
    )
    session.defaultSession.setPermissionCheckHandler(() => false)

    const ctl = new AppController(paths)
    controller = ctl
    const updater = new Updater({
      beforeInstall: () => ctl.stopForUpdate(),
      onInstallFailed: () => {
        if (!ctl.isRunning()) ctl.start()
      }
    })
    registerApiBridge(ctl, updater)
    ctl.start()
    void updater.start()

    // F12 abre las herramientas solo en desarrollo; Ctrl+R no recarga en la instalada
    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    createWindow()

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  // Cerrar el servidor en orden antes de salir (WhatsApp y base de datos)
  app.on('before-quit', (event) => {
    if (quitting || !controller?.isRunning()) return
    event.preventDefault()
    quitting = true
    log.info('[app] Cerrando la aplicación')
    controller
      .stop()
      .catch(() => undefined)
      // En el siguiente ciclo: llamar app.quit() dentro de este mismo evento se ignora
      .finally(() => setImmediate(() => app.quit()))
  })

  // Nunca se incrustan páginas ajenas
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
