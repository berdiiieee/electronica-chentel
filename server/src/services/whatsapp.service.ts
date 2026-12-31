import path from 'path'
import fs from 'fs'
import { EventEmitter } from 'events'
// Import con nombre (no "default"): Baileys es ESM y así funciona igual compilado en CJS
import {
  makeWASocket,
  DisconnectReason,
  useMultiFileAuthState as loadAuthState,
  fetchLatestBaileysVersion,
  type WASocket,
  type WAMessage,
  type WAMessageUpdate,
  type WAVersion
} from '@whiskeysockets/baileys'
import QRCode from 'qrcode'
import { Boom } from '@hapi/boom'
import { pino } from 'pino'
import {
  COUNTRY_NAME,
  resolveNumber,
  type NumberResult,
  type PhoneCountry
} from '../lib/whatsapp-number'

export type { PhoneCountry }

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected'

/** Por qué no salió un mensaje */
export interface SendFailure {
  message: string
  /** Reintentar no lo arregla */
  permanent: boolean
  /** No tiene WhatsApp en su país, pero ese número sí existe en este otro */
  otherCountry?: PhoneCountry
}

const NUMBER_PAUSE_MS = 1500

/** Versión de WhatsApp Web que se usa si no se puede consultar la más nueva (sin internet). */
const FALLBACK_VERSION: WAVersion = [2, 3000, 1027934701]
const MAX_RECONNECT_DELAY_MS = 60_000

/**
 * Conexión con WhatsApp (Baileys, vinculado por QR). Solo corre en la PC principal.
 * Se reconecta sola con espera creciente; "desvincular" cierra la sesión de verdad.
 */
class WhatsAppService extends EventEmitter {
  private sock: WASocket | null = null
  private status: ConnectionStatus = 'disconnected'
  private qrDataUrl: string | null = null
  private connectedNumber: string | null = null
  private sessionDir: string | null = null
  private starting = false
  private stopped = false
  private reconnectDelay = 3000
  private reconnectTimer: NodeJS.Timeout | null = null

  configure(sessionDir: string): void {
    this.sessionDir = sessionDir
  }

  getStatus(): { status: ConnectionStatus; qr: string | null; number: string | null } {
    return { status: this.status, qr: this.qrDataUrl, number: this.connectedNumber }
  }

  isConnected(): boolean {
    return this.status === 'connected' && !!this.sock
  }

  async start(): Promise<void> {
    if (this.starting || this.sock || !this.sessionDir) return
    this.starting = true
    this.stopped = false
    try {
      let version: WAVersion = FALLBACK_VERSION
      try {
        version = (await fetchLatestBaileysVersion()).version
      } catch {
        console.log('[whatsapp] Sin acceso para consultar la versión; se usa la de respaldo')
      }
      const { state, saveCreds } = await loadAuthState(this.sessionDir)

      const sock = makeWASocket({
        version,
        auth: state,
        browser: ['Electrónica Chentel', 'Desktop', '1.0.0'],
        logger: pino({ level: 'silent' }),
        markOnlineOnConnect: false
      })
      this.sock = sock
      this.status = 'connecting'
      // La pantalla dice "Conectando WhatsApp…" en cuanto empieza, no hasta que llega el QR
      this.emit('status', 'connecting')

      sock.ev.on('creds.update', saveCreds)
      sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update

        if (qr) {
          this.status = 'connecting'
          QRCode.toDataURL(qr)
            .then((url) => {
              this.qrDataUrl = url
              this.emit('qr', url)
            })
            .catch((err) => console.error('[whatsapp] Error generando QR:', err))
        }

        if (connection === 'open') {
          this.status = 'connected'
          this.qrDataUrl = null
          this.reconnectDelay = 3000
          this.connectedNumber = sock.user?.id?.split(':')[0] ?? null
          console.log(`[whatsapp] Conectado como ${this.connectedNumber}`)
          this.emit('status', 'connected')
        } else if (connection === 'close') {
          const code = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode
          const loggedOut = code === DisconnectReason.loggedOut
          this.sock = null
          this.status = 'disconnected'
          this.qrDataUrl = null
          this.emit('status', 'disconnected')
          if (loggedOut) {
            // Se cerró la sesión desde el teléfono: borrar credenciales para pedir QR nuevo
            console.log('[whatsapp] Sesión cerrada desde el teléfono')
            this.clearSession()
            if (!this.stopped) this.scheduleReconnect(1000)
          } else if (!this.stopped) {
            console.log(`[whatsapp] Desconectado (código ${code ?? '?'}); reintentando`)
            this.scheduleReconnect()
          }
        }
      })
    } catch (err) {
      console.error('[whatsapp] No se pudo iniciar:', err instanceof Error ? err.message : err)
      this.sock = null
      this.status = 'disconnected'
      if (!this.stopped) this.scheduleReconnect()
    } finally {
      this.starting = false
    }
  }

  private scheduleReconnect(delay?: number): void {
    if (this.reconnectTimer) return
    const wait = delay ?? this.reconnectDelay
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.start().catch((err) => console.error('[whatsapp] Error reconectando:', err))
    }, wait)
  }

  /** Cierra la sesión en WhatsApp, borra las credenciales y genera un QR nuevo. */
  async unlink(): Promise<void> {
    const sock = this.sock
    if (sock) {
      try {
        await sock.logout()
      } catch {
        sock.end(undefined)
      }
    }
    this.sock = null
    this.status = 'disconnected'
    this.qrDataUrl = null
    this.connectedNumber = null
    this.clearSession()
    this.emit('status', 'disconnected')
    this.scheduleReconnect(1000)
  }

  /** Detiene la conexión sin cerrar la sesión (al salir de la app). */
  stop(): void {
    this.stopped = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.sock?.end(undefined)
    this.sock = null
    this.status = 'disconnected'
  }

  private clearSession(): void {
    if (this.sessionDir && fs.existsSync(this.sessionDir)) {
      fs.rmSync(this.sessionDir, { recursive: true, force: true })
    }
  }

  /**
   * Envía un mensaje y espera la confirmación del servidor de WhatsApp.
   * Devuelve null si salió bien, o por qué no salió.
   */
  async send(
    to: string,
    message: string,
    country: PhoneCountry,
    imagePath?: string | null
  ): Promise<SendFailure | null> {
    const retry = (message: string): SendFailure => ({ message, permanent: false })
    if (!this.isConnected() || !this.sock) return retry('WhatsApp no está conectado')
    const sock = this.sock

    const number = await this.checkNumber(to, country)
    if (number.result === 'unknown') return retry('WhatsApp no contestó; se vuelve a intentar')
    if (number.result === 'missing') {
      const { otherCountry } = number
      return otherCountry
        ? {
            message: `Ese número no tiene WhatsApp en ${COUNTRY_NAME[country]}, pero sí en ${COUNTRY_NAME[otherCountry]}`,
            permanent: true,
            otherCountry
          }
        : { message: 'Ese número no tiene WhatsApp', permanent: true }
    }
    const jid = number.jid

    try {
      let sent: WAMessage | undefined
      if (imagePath && fs.existsSync(imagePath)) {
        sent = await sock.sendMessage(jid, { image: fs.readFileSync(imagePath), caption: message })
      } else {
        sent = await sock.sendMessage(jid, { text: message })
      }
      const msgId = sent?.key?.id

      // Espera el ACK del servidor (2) o la entrega (3); 0 = rechazado
      const ack = await new Promise<number | null>((resolve) => {
        const timeout = setTimeout(() => {
          sock.ev.off('messages.update', onUpdate)
          resolve(null)
        }, 15000)
        const onUpdate = (updates: WAMessageUpdate[]): void => {
          for (const u of updates) {
            if (msgId && u.key?.id === msgId && u.update?.status !== undefined) {
              clearTimeout(timeout)
              sock.ev.off('messages.update', onUpdate)
              resolve(u.update.status ?? null)
            }
          }
        }
        sock.ev.on('messages.update', onUpdate)
      })

      if (ack === 0) return retry('WhatsApp rechazó el mensaje')
      return null
    } catch (err) {
      return retry(err instanceof Error ? err.message : 'Error desconocido al enviar')
    }
  }

  private async checkNumber(phone: string, country: PhoneCountry): Promise<NumberResult> {
    const result = await resolveNumber(
      async (numbers) =>
        this.sock?.onWhatsApp(...numbers.map((n) => `${n}@s.whatsapp.net`)) ?? undefined,
      phone,
      country,
      () => new Promise((resolve) => setTimeout(resolve, NUMBER_PAUSE_MS))
    )
    // Para saber por qué falla uno en el taller, sin escribir el teléfono completo
    if (result.result !== 'exists')
      console.warn(
        `[whatsapp] Número terminado en ${phone.slice(-4)} (${country}): ${JSON.stringify(result)}`
      )
    return result
  }
}

/** Logo del negocio que acompaña el aviso de recibido (si existe). */
export function resolveLogoPath(resourcesDir: string): string | null {
  if (!resourcesDir) return null
  const p = path.join(resourcesDir, 'logo.jpeg')
  return fs.existsSync(p) ? p : null
}

export const whatsappService = new WhatsAppService()
