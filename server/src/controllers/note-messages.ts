import { Request, Response } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma'
import { badRequest, notFound } from '../lib/errors'
import { nameOf } from '../lib/client-names'
import { isItemClosed, isItemWaitingPickup, oldInShopCutoff } from '../lib/note-status'
import { COUNTRY_NAME, type PhoneCountry } from '../lib/whatsapp-number'
import { parse, requiredText } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { setPhoneCountry } from '../services/client-phones'
import { messageQueue, type SendOutcome } from '../services/message-queue'
import {
  byNotice,
  contactOf,
  linkNotice,
  manualItems,
  manualTexts,
  sendNotice
} from '../services/note-messages'
import {
  codeOf,
  deviceLabel,
  findItem,
  findLiveNote,
  LIVE,
  loadDetail,
  type NoteWithItems
} from '../services/notes'
import { getSettings } from '../services/settings'

/* ------------------------------------------------------------------ */
/*  Avisar que ya puede venir                                          */
/* ------------------------------------------------------------------ */

const notifySchema = z.object({
  itemIds: z.array(z.string()).optional()
})

/**
 * Avisa de los aparatos que se indiquen (por defecto, los que esperan al cliente y a los que
 * todavía no se les avisa). Un WhatsApp para los listos y otro para los que van sin reparar.
 */
export async function notifyClient(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const data = parse(notifySchema, req.body)
  const note = await findLiveNote(noteId)
  if (!contactOf(note).phone) throw badRequest('El cliente no tiene número de teléfono')

  const items = data.itemIds
    ? data.itemIds.map((id) => findItem(note, id))
    : note.items.filter((i) => isItemWaitingPickup(i) && !i.notifiedAt)
  if (items.length === 0) throw badRequest('No hay aparatos listos a los que falte avisar')
  const notReady = items.find((i) => !isItemWaitingPickup(i))
  if (notReady) throw badRequest(`${codeOf(note, notReady)} todavía no está listo`)

  await prisma.$transaction(async (tx) => {
    await tx.noteItem.updateMany({
      where: { id: { in: items.map((i) => i.id) } },
      data: { notifiedAt: new Date() }
    })
    await audit(
      {
        action: 'notify',
        entity: 'note',
        entityId: noteId,
        summary: byNotice(items)
          .map(
            ([kind, list]) =>
              `${list.map((i) => codeOf(note, i)).join(', ')}: aviso de ${kind === 'ready' ? 'listo' : 'que va sin reparar'}`
          )
          .join('; '),
        device: deviceOf(req)
      },
      tx
    )
  })
  let messageId: string | null = null
  for (const [kind, list] of byNotice(items)) messageId = await sendNotice(note, kind, list)
  res.json({ queued: !!messageId, messageId })
}

export async function resendReceivedMessage(req: Request, res: Response): Promise<void> {
  const note = await findLiveNote(String(req.params.id))
  if (note.items.every(isItemClosed)) {
    throw badRequest('No se puede reenviar el aviso de recibido de una nota entregada o cancelada')
  }
  const messageId = await sendNotice(note, 'received', note.items)
  if (!messageId) throw badRequest('El cliente no tiene número de teléfono')
  // Esperar el resultado real para no decir "enviado" si falló
  res.json(outcomeJson(await messageQueue.waitFor(messageId)))
}

/* ------------------------------------------------------------------ */
/*  Qué hacer con uno que no salió                                     */
/* ------------------------------------------------------------------ */

const outcomeJson = (o: SendOutcome): { sent: boolean } & SendOutcome => ({
  sent: o.status === 'sent',
  ...o
})

async function findMessage(
  req: Request
): Promise<{ note: NoteWithItems; msg: Prisma.WhatsAppMessageGetPayload<object> }> {
  const note = await findLiveNote(String(req.params.id))
  const msg = await prisma.whatsAppMessage.findFirst({
    where: { id: String(req.params.messageId), serviceNoteId: note.id }
  })
  if (!msg) throw notFound('Ese mensaje no existe')
  return { note, msg }
}

/** El número que tiene la nota ahora: si ya se corrigió, el mensaje viejo no va al anterior */
function currentNumber(note: NoteWithItems): { to: string; phoneCountry: PhoneCountry } {
  const { phone, country } = contactOf(note)
  if (!phone) throw badRequest('El cliente no tiene número de teléfono')
  return { to: phone, phoneCountry: country }
}

/** Lo vuelve a poner en la cola y espera a ver qué pasó. */
async function sendAgain(id: string, to: ReturnType<typeof currentNumber>): Promise<SendOutcome> {
  await prisma.whatsAppMessage.update({
    where: { id },
    data: {
      ...to,
      status: 'pending',
      attempts: 0,
      manual: false,
      errorMessage: null,
      otherCountry: null,
      dismissedAt: null
    }
  })
  return messageQueue.waitFor(id, 15_000)
}

/** Volver a intentar un WhatsApp que falló (la cola ya reintenta sola los pendientes). */
export async function retryMessage(req: Request, res: Response): Promise<void> {
  const { note, msg } = await findMessage(req)
  if (msg.status === 'sent') throw badRequest('Ese mensaje ya se envió')
  res.json(outcomeJson(await sendAgain(msg.id, currentNumber(note))))
}

/**
 * "Cambiar a +1": el número no tiene WhatsApp en su país pero sí en el otro. Lo decide una persona
 * (podría ser de alguien más); se corrige en la nota y en la ficha, y se vuelve a mandar.
 */
export async function switchCountry(req: Request, res: Response): Promise<void> {
  const { note, msg } = await findMessage(req)
  const country = msg.otherCountry as PhoneCountry | null
  if (!country) throw badRequest('Ese número no se encontró en otro país')
  if (contactOf(note).phone !== msg.to)
    throw badRequest('La nota ya tiene otro número: usa "Reintentar"')
  await prisma.$transaction(async (tx) => {
    await setPhoneCountry(tx, msg.to, country)
    await tx.serviceNote.update({
      where: { id: note.id },
      data: { contactPhone: msg.to, contactCountry: country }
    })
    await audit(
      {
        action: 'update',
        entity: 'note',
        entityId: note.id,
        summary: `${note.ticketNumber}: el ${msg.to} es de ${COUNTRY_NAME[country]}`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.json(outcomeJson(await sendAgain(msg.id, { to: msg.to, phoneCountry: country })))
}

/** "Ya le avisé" (por llamada, en persona…): deja de salir como pendiente. */
export async function dismissMessage(req: Request, res: Response): Promise<void> {
  const { note, msg } = await findMessage(req)
  if (msg.status !== 'failed') throw badRequest('Ese mensaje no ha fallado')
  await prisma.whatsAppMessage.update({
    where: { id: msg.id },
    data: { dismissedAt: new Date() }
  })
  res.json(await loadDetail(note.id))
}

/* ------------------------------------------------------------------ */
/*  Mandarlo a mano desde WhatsApp Web                                 */
/* ------------------------------------------------------------------ */

/**
 * Se va a abrir en WhatsApp Web: sale de la cola para que no le llegue dos veces. Si al final no se
 * manda, queda como "No se envió", con Reintentar.
 */
export async function holdMessage(req: Request, res: Response): Promise<void> {
  const { note, msg } = await findMessage(req)
  const to = currentNumber(note)
  const { count } = await prisma.whatsAppMessage.updateMany({
    where: { id: msg.id, status: { not: 'sent' } },
    data: {
      ...to,
      status: 'failed',
      manual: true,
      errorMessage: 'Se abrió en WhatsApp Web y no se ha confirmado que se mandó',
      otherCountry: null,
      dismissedAt: null
    }
  })
  if (count === 0) throw badRequest('Ese mensaje ya se envió')
  res.json({ ...to, message: msg.message })
}

/** "Sí, ya lo mandé" */
export async function confirmManual(req: Request, res: Response): Promise<void> {
  const { note, msg } = await findMessage(req)
  if (msg.status !== 'sent')
    await prisma.whatsAppMessage.update({
      where: { id: msg.id },
      data: { status: 'sent', manual: true, sentAt: new Date(), errorMessage: null }
    })
  res.json(await loadDetail(note.id))
}

export async function listManualTexts(req: Request, res: Response): Promise<void> {
  const note = await findLiveNote(String(req.params.id))
  res.json({ ...currentNumber(note), texts: await manualTexts(note) })
}

const manualSchema = z.object({
  kind: z.enum(['received', 'ready', 'unrepaired', 'declined', 'reminder', 'delivered', 'other']),
  message: requiredText('Escribe el mensaje', 4000)
})

/** Uno que se escribió y ya se mandó desde WhatsApp Web: se guarda en la nota. */
export async function saveManualMessage(req: Request, res: Response): Promise<void> {
  const note = await findLiveNote(String(req.params.id))
  const { kind, message } = parse(manualSchema, req.body)
  const now = new Date()
  const items = kind === 'other' ? [] : manualItems(note, kind)
  await prisma.$transaction(async (tx) => {
    const { id } = await tx.whatsAppMessage.create({
      data: {
        ...currentNumber(note),
        message,
        kind,
        manual: true,
        status: 'sent',
        sentAt: now,
        serviceNoteId: note.id
      }
    })
    const where = { id: { in: items.map((i) => i.id) } }
    if (kind === 'reminder')
      await tx.noteItem.updateMany({
        where,
        data: { remindedAt: now, reminderCount: { increment: 1 } }
      })
    if (kind === 'ready' || kind === 'unrepaired' || kind === 'declined')
      await tx.noteItem.updateMany({ where, data: { notifiedAt: now } })
    if (kind !== 'received' && kind !== 'delivered') await linkNotice(tx, id, items)
    await audit(
      {
        action: 'notify',
        entity: 'note',
        entityId: note.id,
        summary: `${note.ticketNumber}: se le escribió desde WhatsApp Web`,
        device: deviceOf(req)
      },
      tx
    )
  })
  res.status(201).json(await loadDetail(note.id))
}

/* ------------------------------------------------------------------ */
/*  Avisos que no salieron                                             */
/* ------------------------------------------------------------------ */

/**
 * Los que fallaron en notas abiertas y todavía hacen falta: el de recibido deja de importar en
 * cuanto le llega otro, y el de un aparato, cuando se le manda otro o se lo llevan.
 */
async function failedNotices(): Promise<
  Prisma.WhatsAppMessageGetPayload<{
    include: { serviceNote: { include: { client: true; items: true; whatsappMessages: true } } }
  }>[]
> {
  const rows = await prisma.whatsAppMessage.findMany({
    where: {
      status: 'failed',
      dismissedAt: null,
      serviceNote: { ...LIVE, status: { in: ['pending', 'completed'] } },
      OR: [
        { kind: 'received' },
        {
          noticeItems: {
            some: {
              OR: [{ status: 'completed' }, { status: 'unrepairable', deliveredAt: null }]
            }
          }
        }
      ]
    },
    include: {
      serviceNote: {
        include: {
          client: true,
          items: { orderBy: [{ position: 'asc' }, { letter: 'asc' }] },
          whatsappMessages: true
        }
      }
    },
    orderBy: { createdAt: 'desc' },
    take: 300
  })
  const seen = new Set<string>()
  return rows.filter((m) => {
    if (m.kind !== 'received') return true
    const later = m.serviceNote.whatsappMessages.some(
      (o) =>
        o.createdAt > m.createdAt || (o.status === 'sent' && o.sentAt && o.sentAt > m.createdAt)
    )
    if (later || seen.has(m.serviceNoteId)) return false
    seen.add(m.serviceNoteId)
    return true
  })
}

export const countFailedNotices = async (): Promise<number> => (await failedNotices()).length

export async function listFailedNotices(_req: Request, res: Response): Promise<void> {
  res.json(
    (await failedNotices()).map((m) => {
      const note = m.serviceNote
      const items = note.items.filter((i) => m.kind === 'received' || i.noticeMessageId === m.id)
      return {
        id: m.id,
        noteId: note.id,
        ticketNumber: note.ticketNumber,
        clientName: nameOf(note),
        phone: note.contactPhone || note.client.phone,
        kind: m.kind,
        error: m.errorMessage,
        otherCountry: m.otherCountry,
        createdAt: m.createdAt,
        devices: items.map((i) => `${codeOf(note, i)} ${deviceLabel(i) || 'Aparato'}`)
      }
    })
  )
}

/* ------------------------------------------------------------------ */
/*  Recordatorios (nunca se mandan solos)                              */
/* ------------------------------------------------------------------ */

/**
 * Aparatos listos que ya llevan `days` días esperando desde que quedaron listos (o desde
 * el último recordatorio). Los de antes de que se guardara "listo" usan la fecha del aviso.
 */
function reminderDue(cutoff: Date): Prisma.NoteItemWhereInput {
  return {
    AND: [
      { OR: [{ status: 'completed' }, { status: 'unrepairable', deliveredAt: null }] },
      {
        OR: [
          { remindedAt: { lte: cutoff } },
          { remindedAt: null, readyAt: { lte: cutoff } },
          { remindedAt: null, readyAt: null, notifiedAt: { lte: cutoff } },
          { remindedAt: null, readyAt: null, notifiedAt: null, updatedAt: { lte: cutoff } }
        ]
      }
    ]
  }
}

function reminderCutoff(days: number, now = new Date()): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}

/**
 * Solo notas de los últimos 90 días: las más viejas (muchas del programa anterior) van en
 * la pestaña "+90 días", donde se decide si se entregaron o se quedaron en el taller.
 */
export async function reminderWhere(): Promise<{
  where: Prisma.ServiceNoteWhereInput
  days: number
}> {
  const { reminderDays } = await getSettings()
  return {
    days: reminderDays,
    where: {
      ...LIVE,
      date: { gte: oldInShopCutoff() },
      items: { some: reminderDue(reminderCutoff(reminderDays)) }
    }
  }
}

/** Las notas a las que toca mandar recordatorio, la que lleva más tiempo primero. */
export async function listReminders(_req: Request, res: Response): Promise<void> {
  const { where, days } = await reminderWhere()
  const notes = await prisma.serviceNote.findMany({
    where,
    include: { client: { select: { id: true, name: true, phone: true } }, items: true },
    take: 300
  })
  const rows = notes
    .map((n) => {
      const waiting = n.items.filter(isItemWaitingPickup)
      const since = waiting
        .map((i) => i.readyAt ?? i.notifiedAt ?? i.updatedAt)
        .sort((a, b) => a.getTime() - b.getTime())[0]
      const last = waiting
        .map((i) => i.remindedAt)
        .filter((d): d is Date => !!d)
        .sort((a, b) => b.getTime() - a.getTime())[0]
      return {
        id: n.id,
        ticketNumber: n.ticketNumber,
        clientName: nameOf(n),
        phone: n.contactPhone || n.client.phone,
        devices: waiting.map((i) => ({
          id: i.id,
          code: codeOf(n, i),
          label: deviceLabel(i) || 'Aparato',
          status: i.status,
          declined: i.declined
        })),
        readySince: since?.toISOString() ?? null,
        lastReminder: last?.toISOString() ?? null,
        reminders: Math.max(0, ...waiting.map((i) => i.reminderCount))
      }
    })
    .sort((a, b) => (a.readySince ?? '').localeCompare(b.readySince ?? ''))
  res.json({ days, notes: rows })
}

/** "Mandar recordatorio": un WhatsApp con los aparatos que esperan a que los recojan. */
export async function remindClient(req: Request, res: Response): Promise<void> {
  const noteId = String(req.params.id)
  const note = await findLiveNote(noteId)
  if (!contactOf(note).phone) throw badRequest('El cliente no tiene número de teléfono')
  const items = note.items.filter(isItemWaitingPickup)
  if (items.length === 0) throw badRequest('No hay aparatos esperando a que los recojan')
  const now = new Date()
  await prisma.$transaction(async (tx) => {
    await tx.noteItem.updateMany({
      where: { id: { in: items.map((i) => i.id) } },
      data: { remindedAt: now, reminderCount: { increment: 1 } }
    })
    await audit(
      {
        action: 'remind',
        entity: 'note',
        entityId: noteId,
        summary: `${items.map((i) => codeOf(note, i)).join(', ')}: recordatorio para que lo recojan`,
        device: deviceOf(req)
      },
      tx
    )
  })
  const messageId = await sendNotice(note, 'reminder', items)
  res.json({ queued: !!messageId, note: await loadDetail(noteId) })
}
