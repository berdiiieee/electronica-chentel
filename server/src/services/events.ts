import { Request, Response } from 'express'
import { changes } from '../lib/changes'
import { whatsappService } from './whatsapp.service'
import { deviceKeyOf } from '../middleware/auth'

/**
 * Avisos en vivo (Server-Sent Events): qué tablas cambiaron y el estado de
 * WhatsApp. Cada PC abierta mantiene una conexión a /api/events.
 */
const HEARTBEAT_MS = 20_000

interface Subscriber {
  res: Response
  deviceKey: string
}
const subscribers = new Set<Subscriber>()

function write(sub: Subscriber, event: unknown): void {
  sub.res.write(`data: ${JSON.stringify(event)}\n\n`)
}

function broadcast(event: unknown): void {
  for (const sub of subscribers) write(sub, event)
}

changes.on('changes', (entities: string[]) => broadcast({ type: 'changes', entities }))
const sendWhatsApp = (): void => broadcast({ type: 'whatsapp', ...whatsappService.getStatus() })
whatsappService.on('status', sendWhatsApp)
whatsappService.on('qr', sendWhatsApp)

const heartbeat = setInterval(() => {
  for (const sub of subscribers) sub.res.write(': latido\n\n')
}, HEARTBEAT_MS)
heartbeat.unref?.()

export function eventsHandler(req: Request, res: Response): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  })
  res.flushHeaders()
  const sub: Subscriber = { res, deviceKey: deviceKeyOf(req) }
  subscribers.add(sub)
  write(sub, { type: 'hello' })
  write(sub, { type: 'whatsapp', ...whatsappService.getStatus() })
  req.on('close', () => subscribers.delete(sub))
}

/** Corta los avisos de una PC (por ejemplo, al desenlazarla). */
export function disconnectSubscribers(deviceKey: string): void {
  for (const sub of subscribers) {
    if (sub.deviceKey === deviceKey) {
      subscribers.delete(sub)
      sub.res.end()
    }
  }
}
