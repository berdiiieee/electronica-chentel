import { startActivity } from './activity'

/**
 * Peticiones al sistema. La pantalla no habla con la red: todo pasa por el
 * proceso principal de Electron (window.chentel, ver src/preload/index.ts),
 * que agrega la llave de acceso.
 */

export class ApiError extends Error {
  status: number
  data: unknown
  code?: string

  constructor(message: string, status: number, data?: unknown) {
    super(message)
    this.status = status
    this.data = data
    if (data && typeof data === 'object' && 'code' in data && typeof data.code === 'string') {
      this.code = data.code
    }
  }
}

type ApiOptions = {
  method?: string
  /** Cuerpo ya convertido a JSON (JSON.stringify) */
  body?: string
  retry?: number
  retryDelayMs?: number
  /** No abrir el teclado del PIN si el servidor lo pide (revisiones en segundo plano) */
  noPinPrompt?: boolean
  /**
   * Revisión en segundo plano (estado de WhatsApp, respaldos, recordatorios): no sale en
   * la barra de "Cargando…", porque nadie la pidió y confundiría.
   */
  quiet?: boolean
}

const isRetryableStatus = (status: number): boolean => [0, 502, 503, 504].includes(status)

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Si una acción necesita el PIN del encargado, se abre el teclado (PinProvider)
 * y, al acertar, la petición se repite sola.
 */
let adminPrompt: (() => Promise<boolean>) | null = null
export function setAdminPrompt(fn: (() => Promise<boolean>) | null): void {
  adminPrompt = fn
}

function errorMessage(status: number, data: unknown): string {
  const message =
    data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
      ? data.error
      : 'Error en la solicitud'
  // La PC principal tiene una versión más vieja que esta pantalla
  if (status === 404 && message === 'Ruta no encontrada') {
    return 'Esta función todavía no está en la PC principal: actualízala o cierra y abre el programa.'
  }
  return message
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  // Solo se reintentan lecturas; guardar dos veces podría duplicar datos
  const retry = options.retry ?? (method === 'GET' ? 2 : 0)
  const retryDelayMs = options.retryDelayMs ?? 400
  // Lo que se está haciendo se dice arriba ("Guardando…" / "Cargando…"), salvo lo de fondo
  const label = method === 'GET' ? 'Cargando…' : 'Guardando…'
  const shown = !options.quiet && !options.noPinPrompt
  let endActivity = shown ? startActivity(label) : () => undefined
  const activity = {
    // Mientras se teclea el PIN no se está guardando nada todavía
    pause: () => endActivity(),
    resume: () => {
      if (shown) endActivity = startActivity(label)
    }
  }
  try {
    return await send<T>(method, path, options, retry, retryDelayMs, activity)
  } finally {
    endActivity()
  }
}

async function send<T>(
  method: string,
  path: string,
  options: ApiOptions,
  retry: number,
  retryDelayMs: number,
  activity: { pause: () => void; resume: () => void }
): Promise<T> {
  let askedPin = false
  let attempt = 0
  for (;;) {
    const res = await window.chentel.request(method, path, options.body)
    if (res.ok) return res.data as T

    const error = new ApiError(errorMessage(res.status, res.data), res.status, res.data)

    if (error.code === 'ADMIN_REQUIRED' && adminPrompt && !askedPin && !options.noPinPrompt) {
      askedPin = true
      activity.pause()
      const ok = await adminPrompt()
      activity.resume()
      if (ok) continue
      throw new ApiError('Se necesita el PIN del encargado.', 403, { code: 'ADMIN_CANCELLED' })
    }

    attempt += 1
    if (method !== 'GET' || attempt > retry || !isRetryableStatus(res.status)) throw error
    await sleep(retryDelayMs)
  }
}

/** Mensaje para mostrar; si se canceló el PIN no hace falta avisar nada. */
export function isCancelledPin(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'ADMIN_CANCELLED'
}
