/**
 * Explica en palabras del taller por qué no se pudo buscar, bajar o instalar una versión
 * nueva. Antes cualquier error decía "revisa el internet" y escondía la causa real.
 * Sin imports de Electron: se prueba en server/test/update-errors.test.ts.
 */
export type UpdateErrorInfo = {
  /** Lo que se muestra en la pantalla */
  message: string
  /** El error tal cual (corto), para mandarlo a quien da soporte */
  detail: string
}

const RULES: Array<{ test: RegExp; message: string }> = [
  // Primero: el sha512 que trae el error puede contener números como 407 o 404
  {
    test: /sha512 checksum mismatch|checksum|ERR_CONTENT_LENGTH_MISMATCH|ERR_INCOMPLETE/i,
    message:
      'La versión nueva se bajó incompleta. Se vuelve a bajar en la siguiente revisión; también puedes darle "Buscar versión nueva".'
  },
  {
    test: /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN|ERR_NETWORK_CHANGED|ERR_ADDRESS_UNREACHABLE|ENETUNREACH/i,
    message: 'Esta PC no tiene internet en este momento. Cuando vuelva, se revisa sola.'
  },
  {
    test: /ETIMEDOUT|ERR_TIMED_OUT|ERR_CONNECTION_(RESET|CLOSED|REFUSED|TIMED_OUT|ABORTED)|ECONNRESET|ECONNREFUSED|socket hang up/i,
    message:
      'La conexión con internet se cortó mientras se buscaba la versión nueva. Se vuelve a intentar sola; también puedes darle "Buscar versión nueva".'
  },
  {
    test: /ERR_CERT|certificate|CERT_|self.signed|UNABLE_TO_VERIFY/i,
    message:
      'Windows no confió en la conexión con GitHub. Revisa que la fecha y la hora de esta PC estén bien; si están bien, puede ser el antivirus.'
  },
  {
    test: /ERR_PROXY|ERR_TUNNEL|ERR_BLOCKED|ERR_ACCESS_DENIED|\b407\b/i,
    message:
      'Algo en esta PC o en la red (antivirus, firewall o proxy) no deja entrar a GitHub, de donde se bajan las versiones.'
  },
  {
    test: /ENOSPC/i,
    message: 'No hay espacio en el disco de esta PC para bajar la versión nueva.'
  },
  {
    test: /EPERM|EACCES|EBUSY|operation not permitted|access is denied/i,
    message:
      'Windows no dejó guardar o abrir la versión nueva (a veces es el antivirus). Cierra el programa, ábrelo otra vez e intenta de nuevo.'
  },
  {
    test: /\b(404|403|429)\b|HttpError|Cannot find latest|No published versions|Unable to find latest version/i,
    message:
      'No se pudo leer la lista de versiones en GitHub. Intenta más tarde; si sigue igual, baja el instalador a mano.'
  },
  {
    test: /elevate|spawn|installer/i,
    message:
      'No se pudo abrir el instalador de la versión nueva. Cierra el programa, ábrelo otra vez y dale "Reiniciar y actualizar"; si Windows pregunta, dale "Sí".'
  }
]

const FALLBACK =
  'No se pudo revisar si hay una versión nueva. Intenta más tarde; si sigue igual, baja el instalador a mano.'

export function describeUpdateError(err: unknown): UpdateErrorInfo {
  const raw =
    err instanceof Error
      ? `${(err as NodeJS.ErrnoException).code ?? ''} ${err.message}`.trim()
      : String(err ?? '')
  // electron-updater a veces pega el cuerpo de la respuesta (HTML de GitHub): se corta
  const detail = raw.replace(/\s+/g, ' ').slice(0, 200)
  const rule = RULES.find((r) => r.test.test(raw))
  return { message: rule?.message ?? FALLBACK, detail }
}
