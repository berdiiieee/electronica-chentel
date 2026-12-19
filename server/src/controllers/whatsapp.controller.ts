import { Request, Response } from 'express'
import { whatsappService } from '../services/whatsapp.service'

export function getStatusHandler(_req: Request, res: Response) {
  res.json(whatsappService.getStatus())
}

export async function startHandler(_req: Request, res: Response) {
  await whatsappService.start()
  res.json({ message: 'WhatsApp iniciando' })
}

export async function disconnectHandler(_req: Request, res: Response) {
  whatsappService.reset()
  res.json({ message: 'WhatsApp reiniciado. Escanea el QR de nuevo.' })
}

export async function testHandler(req: Request, res: Response) {
  const phone = req.body.phone as string | undefined
  if (!phone) {
    res.status(400).json({ error: 'Falta el teléfono' })
    return
  }
  const country = req.body.country === 'us' ? 'us' : 'mx'
  const info = await whatsappService.checkNumber(phone, country)
  const result = await whatsappService.sendMessage(
    phone,
    'Mensaje de prueba de Electrónica Chentel. Si recibes esto, WhatsApp está funcionando.',
    country
  )
  res.json({
    phone,
    country,
    hasWhatsApp: info,
    sent: result
  })
}