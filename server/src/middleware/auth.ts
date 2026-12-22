import crypto from 'crypto'
import { Request, Response, NextFunction } from 'express'

declare module 'express-serve-static-core' {
  interface Request {
    /** Nombre de la PC que hizo la petición */
    deviceName?: string
  }
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb)
}

/**
 * Toda petición debe traer la llave del sistema (Authorization: Bearer ...).
 * Sin ella, el servidor no responde nada aunque alguien llegue a él.
 */
export function requireApiToken(apiToken: string, deviceName: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.path === '/api/health') return next()
    const header = req.get('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    if (!token || !safeEqual(token, apiToken)) {
      res.status(401).json({ error: 'No autorizado' })
      return
    }
    req.deviceName = deviceName
    next()
  }
}

export function deviceOf(req: Request): string {
  return req.deviceName ?? 'desconocida'
}
