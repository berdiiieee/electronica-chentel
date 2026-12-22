import { Request, Response, NextFunction } from 'express'
import prisma from '../lib/prisma'
import { safeEqual, sha256 } from '../lib/secret-hash'

export interface RequestDevice {
  /** 'local' para la propia PC principal; 'device:<id>' para una PC enlazada */
  key: string
  /** Nombre de la PC (sale de la base o de la configuración, nunca del cliente) */
  name: string
  /** id en la tabla devices, solo para PCs enlazadas */
  id?: string
}

declare module 'express-serve-static-core' {
  interface Request {
    device?: RequestDevice
  }
}

const PUBLIC_PATHS = new Set(['/api/health'])

function bearer(req: Request): string {
  const header = req.get('authorization') ?? ''
  return header.startsWith('Bearer ') ? header.slice(7) : ''
}

/**
 * Canal local (127.0.0.1): la ventana de la PC principal. Toda petición debe
 * traer la llave de la sesión, que solo conoce el proceso principal de Electron.
 */
export function requireApiToken(apiToken: string, deviceName: () => string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (PUBLIC_PATHS.has(req.path)) return next()
    const token = bearer(req)
    if (!token || !safeEqual(token, apiToken)) {
      res.status(401).json({ error: 'No autorizado' })
      return
    }
    req.device = { key: 'local', name: deviceName() }
    next()
  }
}

const LAN_PUBLIC_PATHS = new Set(['/api/health', '/api/pair'])
const SEEN_EVERY_MS = 60_000
const lastSeenWrite = new Map<string, number>()

/**
 * Canal de red (HTTPS): las PCs enlazadas. Cada una trae su llave de
 * dispositivo; se busca por su huella y se rechaza si fue desenlazada.
 */
export function requireDeviceToken() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (LAN_PUBLIC_PATHS.has(req.path)) return next()
    const token = bearer(req)
    const device = token
      ? await prisma.device.findUnique({ where: { tokenHash: sha256(token) } })
      : null
    if (!device || device.revokedAt) {
      res.status(401).json({
        error: 'Esta PC no está enlazada con la PC principal.',
        code: 'DEVICE_NOT_LINKED'
      })
      return
    }
    req.device = { key: `device:${device.id}`, name: device.name, id: device.id }

    const now = Date.now()
    if (now - (lastSeenWrite.get(device.id) ?? 0) > SEEN_EVERY_MS) {
      lastSeenWrite.set(device.id, now)
      // Sin pasar por el aviso de cambios: no debe recargar pantallas cada minuto
      await prisma.$executeRaw`UPDATE devices SET last_seen_at = ${new Date(now)} WHERE id = ${device.id}`
    }
    next()
  }
}

export function deviceOf(req: Request): string {
  return req.device?.name ?? 'desconocida'
}

export function deviceKeyOf(req: Request): string {
  return req.device?.key ?? 'desconocida'
}
