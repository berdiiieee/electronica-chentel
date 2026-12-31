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
      /** 'behind': se actualiza esta PC · 'ahead': se actualiza la principal */
      gap: 'behind' | 'ahead' | 'unknown'
    }

export interface LabelSettings {
  design: 'columnas' | 'renglones'
  /** % del tamaño de letra */
  scale: number
  /** mm por lado */
  margins: { top: number; right: number; bottom: number; left: number }
}
/** Lo guardado más el % más grande que cabe con esos márgenes */
export type LabelSettingsView = LabelSettings & { maxScale: number }

/**
 * Una etiqueta de la sección "Etiquetas", como se escribe en la pantalla. Lo vacío no sale
 * (se revisa en server/src/lib/label-data.ts).
 */
export type LabelDraft =
  | { kind: 'price'; price: string | number | null }
  | {
      kind: 'laptop'
      model: string | null
      cpu: string | null
      ram: string | null
      storage: string | null
      os: string | null
      price: string | number | null
    }
  | { kind: 'hotspot'; number: string | null; network: string | null; password: string | null }
  | {
      kind: 'id'
      code: string
      phone: string | null
      clientName: string | null
      device: string | null
      defect: string | null
      /** "2026-12-23" */
      date: string | null
    }
  | { kind: 'text'; text: string }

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

/** Actualizaciones automáticas (ver src/main/updater.ts) */
export type UpdateState =
  | { status: 'off'; reason: string }
  | { status: 'idle'; lastCheck: string | null; upToDate: boolean }
  | { status: 'checking' }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'installing'; version: string }
  | { status: 'error'; message: string; detail?: string; lastCheck: string | null }

export interface UpdateInfo {
  /** Versión instalada en esta PC */
  current: string
  state: UpdateState
}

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

  /** Abre WhatsApp Web en Edge con el número y el mensaje puestos (copied: hay que pegarlo) */
  openWhatsApp: (
    phone: string,
    country: 'mx' | 'us',
    text: string
  ): Promise<{ ok: boolean; error?: string; copied?: boolean }> =>
    ipcRenderer.invoke('chentel:open-whatsapp', phone, country, text),

  newRecoveryCode: (): Promise<string> => ipcRenderer.invoke('chentel:new-recovery-code'),
  printRecovery: (code: string, businessName: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('chentel:print-recovery', code, businessName),
  saveRecoveryPdf: (
    code: string,
    businessName: string
  ): Promise<{ ok: boolean; path?: string; error?: string }> =>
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
  /** Forma de mandar la etiqueta a la DYMO (cada PC guarda la suya) */
  getLabelPrintMode: (): Promise<'vertical' | 'controlador' | 'horizontal'> =>
    ipcRenderer.invoke('chentel:get-label-print-mode'),
  setLabelPrintMode: (mode: 'vertical' | 'controlador' | 'horizontal'): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('chentel:set-label-print-mode', mode),
  /** Diseño, tamaño de letra (%) y márgenes (mm) de la etiqueta en esta PC */
  getLabelSettings: (): Promise<LabelSettingsView> =>
    ipcRenderer.invoke('chentel:get-label-settings'),
  setLabelSettings: (settings: LabelSettings): Promise<LabelSettingsView> =>
    ipcRenderer.invoke('chentel:set-label-settings', settings),
  /** Imagen (data URL) de la etiqueta de prueba o de la última nota, con los ajustes guardados */
  labelPreview: (sample: 'test' | 'last-note'): Promise<string | null> =>
    ipcRenderer.invoke('chentel:label-preview', sample),
  /** Imágenes de las etiquetas de una nota, como van a salir (una por aparato) */
  deviceLabelsPreview: (noteId: string, itemIds: string[] | null): Promise<string[]> =>
    ipcRenderer.invoke('chentel:device-labels-preview', noteId, itemIds),

  /** Sección "Etiquetas": imagen de cómo va a salir (null si no se pudo dibujar) */
  customLabelPreview: (label: LabelDraft): Promise<string | null> =>
    ipcRenderer.invoke('chentel:custom-label-preview', label),
  printCustomLabel: (
    label: LabelDraft,
    copies: number
  ): Promise<{ ok: boolean; error?: string; cancelled?: boolean }> =>
    ipcRenderer.invoke('chentel:print-custom-label', label, copies),
  saveCustomLabelPdf: (
    label: LabelDraft,
    copies: number
  ): Promise<{ ok: boolean; path?: string; error?: string }> =>
    ipcRenderer.invoke('chentel:save-custom-label-pdf', label, copies),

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
    ipcRenderer.invoke('chentel:copy-backup-now'),
  /** Elegir la base del programa anterior (.accdb); devuelve la ruta o null */
  pickLegacyFile: (): Promise<string | null> => ipcRenderer.invoke('chentel:pick-legacy-file'),

  /** Redes de esta PC: { name, category: 'Public' | 'Private' | … }; null fuera de Windows */
  getNetworkProfiles: (): Promise<{ name: string; category: string }[] | null> =>
    ipcRenderer.invoke('chentel:network-profiles'),

  /** Versión instalada y estado de la actualización automática */
  getUpdateInfo: (): Promise<UpdateInfo> => ipcRenderer.invoke('chentel:update-info'),
  onUpdateInfo: (cb: (info: UpdateInfo) => void) => subscribe('chentel:update-info', cb),
  /** Busca una versión nueva ahora (si la hay, se baja sola) */
  checkForUpdate: (): Promise<UpdateInfo> => ipcRenderer.invoke('chentel:update-check'),
  /** "Reiniciar y actualizar": cierra en orden y corre el instalador */
  installUpdate: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('chentel:update-install')
}

export type ChentelBridge = typeof chentel

contextBridge.exposeInMainWorld('chentel', chentel)
