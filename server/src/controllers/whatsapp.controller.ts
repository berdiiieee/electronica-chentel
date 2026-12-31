import { Request, Response } from 'express'
import { z } from 'zod'
import { whatsappService } from '../services/whatsapp.service'
import { parse, phone10, phoneCountry } from '../lib/validate'
import { audit } from '../services/audit'
import { deviceOf } from '../middleware/auth'

export function getStatusHandler(_req: Request, res: Response): void {
  res.json(whatsappService.getStatus())
}

export async function startHandler(_req: Request, res: Response): Promise<void> {
  await whatsappService.start()
  res.json({ message: 'WhatsApp iniciando' })
}

export async function disconnectHandler(req: Request, res: Response): Promise<void> {
  await whatsappService.unlink()
  await audit({
    action: 'whatsapp-unlink',
    entity: 'whatsapp',
    summary: 'Se desvinculó WhatsApp',
    device: deviceOf(req)
  })
  res.json({ message: 'WhatsApp desvinculado. Escanea el código QR de nuevo.' })
}

export async function testHandler(req: Request, res: Response): Promise<void> {
  const data = parse(z.object({ phone: phone10, country: phoneCountry }), req.body)
  const failure = await whatsappService.send(
    data.phone,
    'Mensaje de prueba de Electrónica Chentel. Si recibes esto, WhatsApp está funcionando.',
    data.country
  )
  res.json({
    phone: data.phone,
    country: data.country,
    sent: !failure,
    error: failure?.message ?? null
  })
}
