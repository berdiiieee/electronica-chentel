/** Error con código HTTP y mensaje en español listo para mostrarse en pantalla. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: Record<string, unknown>
  ) {
    super(message)
  }
}

export const badRequest = (message: string): HttpError => new HttpError(400, message)
export const notFound = (message: string): HttpError => new HttpError(404, message)
export const conflict = (message: string, data?: Record<string, unknown>): HttpError =>
  new HttpError(409, message, data)
