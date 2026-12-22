import crypto from 'crypto'
import { Request, Response } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { HttpError, notFound } from '../lib/errors'
import { parse, requiredText } from '../lib/validate'
import { sha256 } from '../lib/secret-hash'
import { cancelPairing, consumePairingProof, createPairingCode } from '../services/pairing'
import { getLanInfo } from '../services/lan-info'
import { disconnectSubscribers } from '../services/events'
import { audit } from '../services/audit'
import { deviceOf } from '../middleware/auth'
import { getPrincipalName } from '../services/device-name'

/** PCs enlazadas (sin las desenlazadas). Verlas no pide PIN. */
export async function listDevicesHandler(req: Request, res: Response): Promise<void> {
  const devices = await prisma.device.findMany({
    where: { revokedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, createdAt: true, lastSeenAt: true }
  })
  res.json({ devices, currentId: req.device?.id ?? null, lan: getLanInfo() !== null })
}

export async function pairingCodeHandler(req: Request, res: Response): Promise<void> {
  if (!getLanInfo()) {
    throw new HttpError(
      503,
      'La conexión de red de esta PC no está lista. Cierra y vuelve a abrir el programa.'
    )
  }
  const result = createPairingCode()
  await audit({
    action: 'pairing-code',
    entity: 'device',
    summary: 'Se pidió un código para enlazar otra PC',
    device: deviceOf(req)
  })
  res.json(result)
}

export function cancelPairingHandler(_req: Request, res: Response): void {
  cancelPairing()
  res.json({ cancelled: true })
}

/**
 * La otra PC se enlaza con el código. Solo existe en el canal de red y no pide
 * llave (todavía no la tiene). Devuelve la llave de dispositivo una sola vez.
 */
export async function pairHandler(req: Request, res: Response): Promise<void> {
  const lan = getLanInfo()
  if (!lan) throw new HttpError(503, 'La PC principal no está lista para enlazar.')
  const data = parse(
    z.object({
      deviceName: requiredText('Escribe el nombre de esta PC', 40),
      proof: z
        .string({ required_error: 'Falta el código de enlace' })
        .regex(/^[0-9a-f]{64}$/i, 'Código de enlace inválido')
    }),
    req.body
  )
  consumePairingProof(data.proof, lan.fingerprint)

  const token = crypto.randomBytes(32).toString('base64url')
  const device = await prisma.$transaction(async (tx) => {
    // Si esa PC ya estaba enlazada (por ejemplo, se reinstaló), la llave vieja deja de servir
    const old = await tx.device.findMany({ where: { name: data.deviceName, revokedAt: null } })
    if (old.length) {
      await tx.device.updateMany({
        where: { id: { in: old.map((d) => d.id) } },
        data: { revokedAt: new Date() }
      })
    }
    return tx.device.create({ data: { name: data.deviceName, tokenHash: sha256(token) } })
  })
  await audit({
    action: 'device-pair',
    entity: 'device',
    entityId: device.id,
    summary: `Se enlazó la PC "${device.name}"`,
    device: device.name
  })
  res.status(201).json({ token, principalName: getPrincipalName(), fingerprint: lan.fingerprint })
}

export async function unlinkDeviceHandler(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id)
  const device = await prisma.device.findFirst({ where: { id, revokedAt: null } })
  if (!device) throw notFound('Esa PC ya no está enlazada.')
  await prisma.device.update({ where: { id }, data: { revokedAt: new Date() } })
  disconnectSubscribers(`device:${id}`)
  await audit({
    action: 'device-unlink',
    entity: 'device',
    entityId: id,
    summary: `Se desenlazó la PC "${device.name}"`,
    device: deviceOf(req)
  })
  res.json({ unlinked: true })
}
