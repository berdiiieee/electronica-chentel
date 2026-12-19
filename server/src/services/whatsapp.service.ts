import path from 'path'
import fs from 'fs'
import { EventEmitter } from 'events'
import {
  default as makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  type WASocket
} from '@whiskeysockets/baileys'
import QRCode from 'qrcode'
import { Boom } from '@hapi/boom'
import { pino } from 'pino'
import prisma from '../lib/prisma'

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected'
export type PhoneCountry = 'mx' | 'us'

class WhatsAppService extends EventEmitter {
  private sock: WASocket | null = null
  private status: ConnectionStatus = 'disconnected'
  private qrDataUrl: string | null = null
  private connectedNumber: string | null = null
  private sessionDir = path.join(__dirname, '..', '..', '.wa-auth')
  private startAttempted = false

  getStatus() {
    return { status: this.status, qr: this.qrDataUrl, number: this.connectedNumber }
  }

  reset(): void {
    this.startAttempted = false
    this.sock = null
    this.status = 'disconnected'
    this.qrDataUrl = null
    this.connectedNumber = null
    this.emit('status', 'disconnected')
  }

  isConnected(): boolean {
    return this.status === 'connected' && !!this.sock
  }

  async start(): Promise<void> {
    if (this.startAttempted) return
    this.startAttempted = true

    const { version, isLatest } = await fetchLatestBaileysVersion()
    const { state, saveCreds } = await useMultiFileAuthState(this.sessionDir)

    const sock = makeWASocket({
      version,
      auth: state,
      browser: ['Electrónica Chentel', 'Desktop', '1.0.0'],
      logger: pino({ level: 'silent' }),
      markOnlineOnConnect: false
    })
    this.sock = sock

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
          .catch((err) => {
            console.error('Error generando QR:', err)
          })
      }

      if (connection === 'open') {
        this.status = 'connected'
        this.qrDataUrl = null
        const me = sock.user?.id?.split(':')[0] ?? null
        this.connectedNumber = me
        console.log(`WhatsApp conectado como ${me}`)
        this.emit('status', 'connected')
      } else if (connection === 'close') {
        const shouldReconnect =
          (lastDisconnect?.error as Boom | undefined)?.output?.statusCode !==
          DisconnectReason.loggedOut
        this.status = 'disconnected'
        this.qrDataUrl = null
        console.log('WhatsApp desconectado, reconectando:', shouldReconnect)
        this.emit('status', 'disconnected')
        if (shouldReconnect) {
          setTimeout(() => {
            this.startAttempted = false
            this.start().catch((err) => console.error('Error reconectando WhatsApp:', err))
          }, 3000)
        } else {
          this.startAttempted = false
          this.sock = null
        }
      }
    })

    console.log(`WhatsApp iniciando (versión ${version ? version.join('.') : 'latest'})`)
  }

  async sendMessage(
    to: string,
    message: string,
    country: PhoneCountry = 'mx',
    mediaPath?: string
  ): Promise<boolean> {
    if (!this.isConnected() || !this.sock) {
      console.log('sendMessage: no conectado')
      return false
    }

    const sock = this.sock

    // Resuelve el JID autoritativo del número (formato correcto según WhatsApp)
    const info = await this.checkNumber(to, country)
    if (!info) {
      console.log(`sendMessage: no se pudo verificar número ${to}`)
      return false
    }
    if (!info.exists) {
      console.log(`sendMessage: ${to} NO tiene WhatsApp`)
      return false
    }
    const jid = info.jid ?? `${normalizePhone(to, country)}@s.whatsapp.net`
    console.log(`sendMessage -> ${jid}: "${message.slice(0, 60)}..."`)

    try {
      let sent: import('@whiskeysockets/baileys').WAMessage | undefined
      if (mediaPath && fs.existsSync(mediaPath)) {
        const image = fs.readFileSync(mediaPath)
        sent = await sock.sendMessage(jid, { image, caption: message })
      } else {
        sent = await sock.sendMessage(jid, { text: message })
      }
      const msgId = sent?.key?.id

      // Espera el ACK del servidor (2) o entrega (3); ERROR (0) = falló
      const ack = await new Promise<number | null>((resolve, reject) => {
        const timeout = setTimeout(() => resolve(null), 15000)

        const onUpdate = (updates: import('@whiskeysockets/baileys').WAMessageUpdate[]) => {
          for (const u of updates) {
            const id = u.key?.id ?? null
            if (msgId && id === msgId && u.update?.status !== undefined) {
              clearTimeout(timeout)
              sock.ev.off('messages.update', onUpdate)
              resolve(u.update.status)
            }
          }
        }

        sock.ev.on('messages.update', onUpdate)
      })

      if (ack === 0) {
        console.error(`sendMessage ERROR (rechazado) -> ${jid}`)
        return false
      }
      if (ack === null) {
        console.log(`sendMessage sin ACK confirmado -> ${jid}`)
        return true
      }
      console.log(`sendMessage OK (ack=${ack}) -> ${jid}`)
      return true
    } catch (err) {
      console.error(`sendMessage FAIL -> ${jid}:`, err instanceof Error ? err.message : err)
      return false
    }
  }

  async checkNumber(
    phone: string,
    country: PhoneCountry = 'mx'
  ): Promise<{ exists: boolean; jid: string | null } | null> {
    if (!this.sock) return null
    const jid = `${normalizePhone(phone, country)}@s.whatsapp.net`
    try {
      const result = await this.sock.onWhatsApp(jid)
      const entry = result?.find((r) => r.exists)
      return { exists: !!entry, jid: entry?.jid ?? jid }
    } catch (err) {
      console.error('checkNumber FAIL:', err instanceof Error ? err.message : err)
      return null
    }
  }
}

function normalizePhone(phone: string, country: PhoneCountry = 'mx'): string {
  const digits = phone.replace(/[^0-9]/g, '')
  if (country === 'us') {
    const local = digits.slice(-10)
    return `1${local}`
  }
  const local = digits.slice(-10)
  return `521${local}`
}

function resolveLogoPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '..', '..', '..', 'img_logo.jpeg'),
    path.resolve(__dirname, '..', '..', '..', '..', 'img_logo.jpeg')
  ]
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return null
}

export const BUSINESS_LOGO_PATH = resolveLogoPath()

export const whatsappService = new WhatsAppService()

export async function createAndSendWhatsAppMessage(
  to: string,
  message: string,
  serviceNoteId: string,
  country: PhoneCountry = 'mx',
  mediaPath?: string
): Promise<void> {
  try {
    const sent = await whatsappService.sendMessage(to, message, country, mediaPath)
    await prisma.whatsAppMessage.create({
      data: {
        to,
        message,
        status: sent ? 'sent' : 'pending',
        sentAt: sent ? new Date() : null,
        serviceNoteId,
        errorMessage: sent ? null : 'WhatsApp no conectado o falló el envío'
      }
    })
  } catch (err) {
    console.error('Error registrando mensaje WhatsApp:', err)
    await prisma.whatsAppMessage.create({
      data: {
        to,
        message,
        status: 'pending',
        serviceNoteId,
        errorMessage: err instanceof Error ? err.message : 'Error desconocido'
      }
    })
  }
}