const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api'

export class ApiError extends Error {
  status: number
  data: unknown

  constructor(message: string, status: number, data?: unknown) {
    super(message)
    this.status = status
    this.data = data
  }
}

type ApiOptions = RequestInit & {
  retry?: number
  retryDelayMs?: number
}

const isRetryableStatus = (status: number): boolean => [429, 502, 503, 504].includes(status)

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toString().toUpperCase()
  const defaultRetry = method === 'GET' ? 2 : 0
  const { retry = defaultRetry, retryDelayMs = 300, ...fetchOptions } = options
  const headers = {
    Accept: 'application/json',
    ...(fetchOptions.headers as Record<string, string> | undefined)
  }

  if (fetchOptions.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }

  const request = async () => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch(`${API}${path}`, {
        ...fetchOptions,
        headers,
        signal: controller.signal
      })

      const text = await response.text()
      const contentType = response.headers.get('content-type') ?? ''
      const isJson = contentType.includes('application/json')
      const data = isJson && text ? JSON.parse(text) : text || null

      if (!response.ok) {
        const message =
          isJson && data && typeof data === 'object' && 'error' in data
            ? (data as { error: string }).error
            : text || response.statusText || 'Error en la solicitud'
        throw new ApiError(message, response.status, data)
      }

      return data as T
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new ApiError('Respuesta inválida del servidor', 500)
      }
      if (error instanceof ApiError) {
        throw error
      }
      if (controller.signal.aborted) {
        throw new ApiError('La solicitud tardó demasiado', 408)
      }
      throw new ApiError(error instanceof Error ? error.message : 'Error de conexión', 0)
    } finally {
      clearTimeout(timeout)
    }
  }

  let attempt = 0
  while (true) {
    try {
      return await request()
    } catch (error) {
      attempt += 1
      const shouldRetry =
        attempt <= retry &&
        !(method === 'POST' || method === 'PATCH') &&
        error instanceof ApiError &&
        (error.status === 0 || isRetryableStatus(error.status))

      if (!shouldRetry) {
        throw error
      }

      await sleep(retryDelayMs)
    }
  }
}
