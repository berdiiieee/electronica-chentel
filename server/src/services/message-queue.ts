import prisma from '../lib/prisma'
import { whatsappService, type PhoneCountry } from './whatsapp.service'

const MAX_ATTEMPTS = 5
const RETRY_EVERY_MS = 2 * 60_000
const GAP_BETWEEN_MESSAGES_MS = 2000
/** Fallos que no se arreglan reintentando */
const PERMANENT_ERRORS = ['Ese número no tiene WhatsApp']

export interface SendOutcome {
  status: 'sent' | 'pending' | 'failed'
  error: string | null
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/**
 * Cola de mensajes de WhatsApp. Cada aviso se guarda primero como "pendiente"
 * en la nota y se envía en segundo plano, uno por uno y con pausa entre ellos.
 * Los que fallan se reintentan cada 2 minutos (máximo 5 intentos).
 */
class MessageQueue {
  private running = false
  private timer: NodeJS.Timeout | null = null
  private logoPath: string | null = null
  private waiters = new Map<string, Array<(o: SendOutcome) => void>>()

  configure(logoPath: string | null): void {
    this.logoPath = logoPath
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.kick(), RETRY_EVERY_MS)
    whatsappService.on('status', (s: string) => {
      if (s === 'connected') this.kick()
    })
    this.kick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Guarda el mensaje como pendiente y lo manda en segundo plano. Devuelve su id. */
  async enqueue(msg: {
    to: string
    phoneCountry: string
    message: string
    serviceNoteId: string
    withLogo?: boolean
  }): Promise<string> {
    const row = await prisma.whatsAppMessage.create({
      data: {
        to: msg.to,
        phoneCountry: msg.phoneCountry === 'us' ? 'us' : 'mx',
        message: msg.message,
        withLogo: !!msg.withLogo,
        serviceNoteId: msg.serviceNoteId,
        status: 'pending'
      }
    })
    this.kick()
    return row.id
  }

  /** Espera el resultado de un mensaje (para "Reenviar", que debe decir la verdad). */
  waitFor(id: string, timeoutMs = 30_000): Promise<SendOutcome> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.removeWaiter(id, done)
        resolve({ status: 'pending', error: 'WhatsApp tardó en responder; se seguirá intentando' })
      }, timeoutMs)
      const done = (o: SendOutcome): void => {
        clearTimeout(timer)
        resolve(o)
      }
      const list = this.waiters.get(id) ?? []
      list.push(done)
      this.waiters.set(id, list)
      this.kick()
    })
  }

  private removeWaiter(id: string, fn: (o: SendOutcome) => void): void {
    const list = (this.waiters.get(id) ?? []).filter((f) => f !== fn)
    if (list.length) this.waiters.set(id, list)
    else this.waiters.delete(id)
  }

  private settle(id: string, outcome: SendOutcome): void {
    const list = this.waiters.get(id)
    if (!list) return
    this.waiters.delete(id)
    for (const fn of list) fn(outcome)
  }

  /** Procesa los pendientes (si ya está procesando, no hace nada). */
  kick(): void {
    if (this.running) return
    this.running = true
    this.process()
      .catch((err) => console.error('[mensajes] Error procesando la cola:', err))
      .finally(() => {
        this.running = false
      })
  }

  private async process(): Promise<void> {
    // Cada mensaje se intenta máximo una vez por vuelta, para no atorar a los demás
    const tried: string[] = []
    for (;;) {
      if (!whatsappService.isConnected()) {
        // Sin conexión: quien espera un resultado se entera de que quedó pendiente
        for (const id of [...this.waiters.keys()]) {
          this.settle(id, {
            status: 'pending',
            error: 'WhatsApp no está conectado; se enviará al reconectar'
          })
        }
        return
      }
      const next = await prisma.whatsAppMessage.findFirst({
        where: { status: 'pending', attempts: { lt: MAX_ATTEMPTS }, id: { notIn: tried } },
        orderBy: { createdAt: 'asc' },
        include: { serviceNote: { select: { deletedAt: true } } }
      })
      if (!next) return
      tried.push(next.id)

      if (next.serviceNote.deletedAt) {
        await prisma.whatsAppMessage.update({
          where: { id: next.id },
          data: { status: 'failed', errorMessage: 'La nota está en la Papelera' }
        })
        this.settle(next.id, { status: 'failed', error: 'La nota está en la Papelera' })
        continue
      }

      const error = await whatsappService.send(
        next.to,
        next.message,
        next.phoneCountry as PhoneCountry,
        next.withLogo ? this.logoPath : null
      )

      if (!error) {
        await prisma.whatsAppMessage.update({
          where: { id: next.id },
          data: {
            status: 'sent',
            sentAt: new Date(),
            errorMessage: null,
            attempts: { increment: 1 }
          }
        })
        this.settle(next.id, { status: 'sent', error: null })
      } else if (!whatsappService.isConnected()) {
        // Se desconectó a la mitad: no cuenta como intento
        await prisma.whatsAppMessage.update({
          where: { id: next.id },
          data: { errorMessage: error }
        })
        continue
      } else {
        const attempts = next.attempts + 1
        const permanent = PERMANENT_ERRORS.includes(error) || attempts >= MAX_ATTEMPTS
        await prisma.whatsAppMessage.update({
          where: { id: next.id },
          data: { attempts, errorMessage: error, status: permanent ? 'failed' : 'pending' }
        })
        this.settle(next.id, { status: permanent ? 'failed' : 'pending', error })
      }
      await sleep(GAP_BETWEEN_MESSAGES_MS)
    }
  }
}

export const messageQueue = new MessageQueue()
