import { Request, Response, NextFunction } from 'express'
import { Prisma } from '@prisma/client'

const ERROR_MESSAGES: Record<string, string> = {
  P2025: 'El recurso solicitado no existe',
  P2002: 'Ya existe un registro con ese valor',
  P2014: 'La operación violó una restricción de relación',
  P2003: 'El registro relacionado no existe'
}

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const message = ERROR_MESSAGES[err.code] ?? 'Error de base de datos'
    console.error('[DB Error]', err.code, err.message)
    res.status(400).json({ error: message })
    return
  }

  console.error('[Error]', err.message)
  res.status(500).json({
    error: 'Error interno del servidor. Intenta de nuevo.'
  })
}
