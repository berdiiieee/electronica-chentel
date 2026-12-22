import { BrowserWindow, ipcMain } from 'electron'
import type { ServerManager } from './server-process'
import log from './logger'

export interface BridgeRequest {
  method: string
  path: string
  body?: string
}
export interface BridgeResponse {
  ok: boolean
  status: number
  data: unknown
}

const METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])
const NO_CONNECTION =
  'No hay conexión con el sistema. Cierra y vuelve a abrir el programa; si sigue igual, avisa al encargado.'

/**
 * La pantalla nunca habla con la red: pide los datos por IPC y aquí se hace la
 * petición al servidor con la llave. Así la llave nunca llega a la interfaz.
 */
export function registerApiBridge(server: ServerManager): void {
  ipcMain.handle('chentel:request', async (_event, req: BridgeRequest): Promise<BridgeResponse> => {
    const method = String(req?.method ?? 'GET').toUpperCase()
    const path = String(req?.path ?? '')
    if (!METHODS.has(method) || !path.startsWith('/') || path.includes('..')) {
      return { ok: false, status: 400, data: { error: 'Petición inválida' } }
    }

    let port: number
    try {
      port = await server.waitReady()
    } catch (err) {
      return {
        ok: false,
        status: 503,
        data: { error: err instanceof Error && err.message ? err.message : NO_CONNECTION }
      }
    }

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${server.token}`,
          Accept: 'application/json',
          ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {})
        },
        body: req.body,
        signal: AbortSignal.timeout(45_000)
      })
      const text = await res.text()
      let data: unknown = null
      if (text) {
        try {
          data = JSON.parse(text)
        } catch {
          data = { error: 'Respuesta inválida del sistema' }
        }
      }
      return { ok: res.ok, status: res.status, data }
    } catch (err) {
      log.warn(`[bridge] ${method} ${path} falló:`, err instanceof Error ? err.message : err)
      const timeout = err instanceof Error && err.name === 'TimeoutError'
      return {
        ok: false,
        status: 0,
        data: {
          error: timeout
            ? 'El sistema tardó demasiado en responder. Intenta de nuevo.'
            : NO_CONNECTION
        }
      }
    }
  })

  ipcMain.handle('chentel:server-state', () => server.getState())
  ipcMain.handle('chentel:server-retry', () => server.retry())

  server.on('state', (state) => {
    for (const win of BrowserWindow.getAllWindows())
      win.webContents.send('chentel:server-state', state)
  })
}
