import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

export interface ServerState {
  status: 'starting' | 'ready' | 'failed' | 'stopped'
  port?: number
  error?: string
}
export interface BridgeResponse {
  ok: boolean
  status: number
  data: unknown
}

/**
 * Lo único que la pantalla puede pedirle al sistema. No hay acceso a Node ni a la red.
 */
const chentel = {
  request: (method: string, path: string, body?: string): Promise<BridgeResponse> =>
    ipcRenderer.invoke('chentel:request', { method, path, body }),
  getServerState: (): Promise<ServerState> => ipcRenderer.invoke('chentel:server-state'),
  retryServer: (): Promise<void> => ipcRenderer.invoke('chentel:server-retry'),
  onServerState: (callback: (state: ServerState) => void): (() => void) => {
    const handler = (_e: IpcRendererEvent, state: ServerState): void => callback(state)
    ipcRenderer.on('chentel:server-state', handler)
    return () => ipcRenderer.removeListener('chentel:server-state', handler)
  }
}

export type ChentelBridge = typeof chentel

contextBridge.exposeInMainWorld('chentel', chentel)
