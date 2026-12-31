import prisma from '../lib/prisma'
import { whatsappService, type PhoneCountry } from './whatsapp.service'

const MAX_ATTEMPTS = 5
const RETRY_EVERY_MS = 2 * 60_000
/**
 * Estos esperan un poco antes de salir: si se marcó por error, "Deshacer" los detiene y el
 * cliente no recibe nada.
 */
const UNDO_MS = 10_000
const CAN_UNDO: MessageKind[] = ['ready', 'unrepaired', 'declined', 'delivered']

export type MessageKind =
  | 'received'
  | 'ready'
  | 'unrepaired'
  | 'declined'
  | 'reminder'
  | 'delivered'
  /** Escrito a mano, sin plantilla */
  | 'other'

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
  /** Pausa entre un mensaje y otro */
  gapMs = 2000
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
    kind: MessageKind
    withLogo?: boolean
  }): Promise<string> {
    const row = await prisma.whatsAppMessage.create({
      data: {
        to: msg.to,
        phoneCountry: msg.phoneCountry === 'us' ? 'us' : 'mx',
        message: msg.message,
        withLogo: !!msg.withLogo,
        serviceNoteId: msg.serviceNoteId,
        kind: msg.kind,
        status: 'pending'
      }
    })
    if (CAN_UNDO.includes(msg.kind)) this.kickIn(UNDO_MS + 100)
    else this.kick()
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

  /** Los procesa dentro de un rato; si en ese momento está ocupada, en cuanto se desocupe. */
  private kickIn(ms: number): void {
    setTimeout(() => (this.running ? this.kickIn(1000) : this.kick()), ms).unref()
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
        where: {
          status: 'pending',
          attempts: { lt: MAX_ATTEMPTS },
          id: { notIn: tried },
          // Los que todavía se pueden deshacer esperan su turno
          NOT: { kind: { in: CAN_UNDO }, createdAt: { gt: new Date(Date.now() - UNDO_MS) } }
        },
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

      const failure = await whatsappService.send(
        next.to,
        next.message,
        next.phoneCountry as PhoneCountry,
        next.withLogo ? this.logoPath : null
      )

      if (!failure) {
        await prisma.whatsAppMessage.update({
          where: { id: next.id },
          data: {
            status: 'sent',
            sentAt: new Date(),
            errorMessage: null,
            dismissedAt: null,
            otherCountry: null,
            attempts: { increment: 1 }
          }
        })
        this.settle(next.id, { status: 'sent', error: null })
      } else {
        // Se desconectó a la mitad: no cuenta como intento
        const offline = !whatsappService.isConnected()
        const attempts = next.attempts + (offline ? 0 : 1)
        const failed = !offline && (failure.permanent || attempts >= MAX_ATTEMPTS)
        const status = failed ? 'failed' : 'pending'
        await prisma.whatsAppMessage.updateMany({
          // Si mientras tanto se canceló o se abrió para mandarlo a mano, se queda así
          where: { id: next.id, status: 'pending' },
          data: {
            attempts,
            status,
            errorMessage: failure.message,
            otherCountry: failure.otherCountry ?? null
          }
        })
        if (offline) continue
        this.settle(next.id, { status, error: failure.message })
      }
      await sleep(this.gapMs)
    }
  }
}

export const messageQueue = new MessageQueue()
