import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

export type ConnectionState =
  | { status: 'setup' }
  | { status: 'starting' }
  | { status: 'ready' }
  | { status: 'failed'; error?: string }
  | { status: 'offline'; principalName: string }
  | { status: 'unlinked'; principalName: string }
  /** La principal tiene otra versión del programa: hay que actualizar las dos */
  | {
      status: 'mismatch'
      principalName: string
      principal: { version: string; schema: string }
      local: { version: string; schema: string }
    }

export interface AppInfo {
  mode: 'principal' | 'secundaria' | null
  deviceName: string | null
  principal: { name: string; host: string } | null
  lan: { ready: boolean; port: number; error?: string } | null
  addresses: string[]
  backupDir: string
  secondaryCopy: { lastAt: string; file: string } | null
}

export interface BackupInfo {
  file: string
  name: string
  createdAt: string
  device: string
  businessName: string
  notes: number
  clients: number
  lastFolio: string | null
}

type InspectResult = { ok: true; info: BackupInfo } | { ok: false; error: string }

export interface BridgeResponse {
  ok: boolean
  status: number
  data: unknown
}

export interface ServerEvent {
  type: string
  [key: string]: unknown
}

export interface FoundPrincipal {
  host: string
  port: number
  name: string
  fingerprint: string
}

type Result = { ok: true } | { ok: false; error?: string; code?: string }

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

/**
 * Lo único que la pantalla puede pedirle al sistema. No hay acceso a Node ni a la red.
 */
const chentel = {
  request: (method: string, path: string, body?: string): Promise<BridgeResponse> =>
    ipcRenderer.invoke('chentel:request', { method, path, body }),

  getConnection: (): Promise<ConnectionState> => ipcRenderer.invoke('chentel:connection'),
  onConnection: (cb: (state: ConnectionState) => void) => subscribe('chentel:connection', cb),
  retry: (): Promise<void> => ipcRenderer.invoke('chentel:retry'),

  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('chentel:app-info'),
  onAppInfo: (cb: (info: AppInfo) => void) => subscribe('chentel:app-info', cb),

  /** Avisos en vivo del servidor: { type: 'changes', entities } y { type: 'whatsapp', ... } */
  onServerEvent: (cb: (event: ServerEvent) => void) => subscribe('chentel:event', cb),

  setupPrincipal: (deviceName: string): Promise<Result> =>
    ipcRenderer.invoke('chentel:setup-principal', deviceName),
  discover: (): Promise<FoundPrincipal[]> => ipcRenderer.invoke('chentel:discover'),
  pair: (opts: {
    host: string
    port?: number
    code: string
    deviceName: string
    fingerprint?: string
  }): Promise<Result> => ipcRenderer.invoke('chentel:pair', opts),
  unlinkSelf: (): Promise<Result> => ipcRenderer.invoke('chentel:unlink-self'),

  newRecoveryCode: (): Promise<string> => ipcRenderer.invoke('chentel:new-recovery-code'),
  printRecovery: (code: string, businessName: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('chentel:print-recovery', code, businessName),
  saveRecoveryPdf: (code: string, businessName: string): Promise<{ ok: boolean; path?: string }> =>
    ipcRenderer.invoke('chentel:save-recovery-pdf', code, businessName),

  /** Etiquetas DYMO de los aparatos de una nota (itemIds null = todos) */
  printDeviceLabels: (
    noteId: string,
    itemIds: string[] | null,
    copies: number
  ): Promise<{ ok: boolean; error?: string; cancelled?: boolean }> =>
    ipcRenderer.invoke('chentel:print-device-labels', noteId, itemIds, copies),
  saveDeviceLabelsPdf: (
    noteId: string,
    itemIds: string[] | null,
    copies: number
  ): Promise<{ ok: boolean; path?: string; error?: string }> =>
    ipcRenderer.invoke('chentel:save-device-labels-pdf', noteId, itemIds, copies),
  listPrinters: (): Promise<{ name: string; displayName: string }[]> =>
    ipcRenderer.invoke('chentel:list-printers'),
  getLabelPrinter: (): Promise<string | null> => ipcRenderer.invoke('chentel:get-label-printer'),
  setLabelPrinter: (name: string | null): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('chentel:set-label-printer', name),
  printTestLabel: (): Promise<{ ok: boolean; error?: string; cancelled?: boolean }> =>
    ipcRenderer.invoke('chentel:print-test-label'),

  chooseFolder: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('chentel:choose-folder', defaultPath),
  openFolder: (folder: string): Promise<boolean> =>
    ipcRenderer.invoke('chentel:open-folder', folder),
  pickBackupFile: (defaultPath?: string): Promise<InspectResult | null> =>
    ipcRenderer.invoke('chentel:backup-pick-file', defaultPath),
  inspectBackup: (folder: string, name: string): Promise<InspectResult> =>
    ipcRenderer.invoke('chentel:backup-inspect', folder, name),
  unlockBackup: (
    file: string,
    secret: string
  ): Promise<
    | {
        ok: true
        summary: { notes: number; clients: number; lastFolio: string | null; info: BackupInfo }
      }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('chentel:backup-unlock', file, secret),
  restoreBackup: (
    deviceName?: string
  ): Promise<
    { ok: true; savedCopy: string | null } | { ok: false; error: string; code?: string }
  > => ipcRenderer.invoke('chentel:backup-restore', deviceName),
  copyBackupNow: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('chentel:copy-backup-now')
}

export type ChentelBridge = typeof chentel

contextBridge.exposeInMainWorld('chentel', chentel)
