import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { clipboard, shell } from 'electron'
import log from './logger'

/**
 * Mandar un WhatsApp a mano: abre WhatsApp Web en Edge con el número y el mensaje ya puestos. Solo
 * falta darle "Enviar" ahí.
 */

/** Windows no abre ligas más largas que esto por su cuenta */
const MAX_LINK = 2000
const MAX_TEXT = 4000

/** Solo acepta dígitos y texto: la pantalla no puede abrir cualquier página */
export function whatsAppWebUrl(phone: unknown, country: unknown, text: unknown): string | null {
  const digits = String(phone ?? '').replace(/\D/g, '')
  if (digits.length !== 10) return null
  const number = `${country === 'us' ? '1' : '52'}${digits}`
  const message = String(text ?? '')
    .slice(0, MAX_TEXT)
    .trim()
  return `https://web.whatsapp.com/send?phone=${number}${message ? `&text=${encodeURIComponent(message)}` : ''}`
}

function edgePath(): string | null {
  const roots = [
    process.env['ProgramFiles(x86)'],
    process.env.ProgramFiles,
    process.env.LOCALAPPDATA
  ]
  const candidates = roots
    .filter((r): r is string => !!r)
    .map((r) => path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
  return candidates.find((p) => fs.existsSync(p)) ?? null
}

/** Abre Edge directamente (sin el límite de largo de Windows). false si no se pudo. */
function openInEdge(url: string): Promise<boolean> {
  const exe = edgePath()
  if (!exe) return Promise.resolve(false)
  return new Promise((resolve) => {
    const child = spawn(exe, [url], { detached: true, stdio: 'ignore' })
    child.once('error', (err) => {
      log.warn('[whatsapp] No se pudo abrir Edge:', err.message)
      resolve(false)
    })
    child.once('spawn', () => {
      child.unref()
      resolve(true)
    })
  })
}

export async function openWhatsAppWeb(
  phone: unknown,
  country: unknown,
  text: unknown
): Promise<{ ok: boolean; error?: string; copied?: boolean }> {
  const url = whatsAppWebUrl(phone, country, text)
  if (!url) return { ok: false, error: 'El teléfono debe tener 10 dígitos' }
  // En las pruebas e2e nunca se abre el navegador: la liga se guarda en un archivo
  if (process.env.CHENTEL_E2E === '1') {
    const file = process.env.CHENTEL_E2E_PICK_OPEN
    if (file) fs.writeFileSync(file, url)
    return { ok: true }
  }
  if (process.platform === 'win32' && (await openInEdge(url))) return { ok: true }
  // Sin Edge: el navegador de la PC. Si el mensaje no cabe en la liga, se copia para pegarlo
  const copied = url.length > MAX_LINK
  if (copied) clipboard.writeText(String(text))
  try {
    await shell.openExternal(copied ? whatsAppWebUrl(phone, country, '')! : url)
    return { ok: true, copied }
  } catch (err) {
    log.error('[whatsapp] No se pudo abrir WhatsApp Web:', err)
    return { ok: false, error: 'No se pudo abrir el navegador de esta PC' }
  }
}
