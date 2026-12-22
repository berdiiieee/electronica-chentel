import { Request, Response, NextFunction } from 'express'
import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import { HttpError } from '../lib/errors'

const PRISMA_MESSAGES: Record<string, { status: number; message: string }> = {
  P2025: { status: 404, message: 'Ese registro ya no existe. Actualiza la pantalla.' },
  P2002: { status: 409, message: 'Ya existe un registro con ese valor.' },
  P2003: { status: 400, message: 'El registro relacionado no existe.' },
  P2014: { status: 400, message: 'La operación rompería una relación entre registros.' }
}

// Express reconoce el manejador de errores por tener 4 parámetros
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...err.data })
    return
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: err.issues[0]?.message ?? 'Datos inválidos' })
    return
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const known = PRISMA_MESSAGES[err.code]
    console.error('[DB]', err.code, err.message)
    res
      .status(known?.status ?? 500)
      .json({ error: known?.message ?? 'Error de base de datos. Intenta de nuevo.' })
    return
  }
  // JSON mal formado en el cuerpo de la petición
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Datos con formato inválido' })
    return
  }
  console.error('[Error]', err instanceof Error ? (err.stack ?? err.message) : err)
  res.status(500).json({ error: 'Error interno del sistema. Intenta de nuevo.' })
}
