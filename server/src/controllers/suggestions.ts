import { Request, Response } from 'express'
import { z } from 'zod'
import { badRequest } from '../lib/errors'
import { parse, requiredText } from '../lib/validate'
import { deviceOf } from '../middleware/auth'
import { audit } from '../services/audit'
import { findDeviceType } from '../services/catalog'
import {
  SUGGESTION_LISTS,
  isByDevice,
  listHidden,
  setHidden,
  type SuggestionList
} from '../services/hidden-suggestions'

/** Lo que se quitó de las listas que son iguales para todos (aparatos y Etiquetas) */
export async function listHiddenHandler(_req: Request, res: Response): Promise<void> {
  res.json(await listHidden())
}

const hiddenBody = z.object({
  list: z.enum(SUGGESTION_LISTS),
  /** De qué aparato es la lista (solo marca, falla y accesorios) */
  device: z.string().trim().max(120).optional(),
  name: requiredText('Falta decir qué se quita', 300),
  hidden: z.boolean()
})

/** Cómo se dice en el historial: "“JVC 60” de las marcas de TV / Television" */
const LIST_NAMES: Record<SuggestionList, string> = {
  device: 'los aparatos',
  brand: 'las marcas de',
  defect: 'las fallas de',
  accessory: 'lo que dejan con',
  model: 'los modelos',
  cpu: 'los procesadores',
  ram: 'la RAM',
  storage: 'los discos',
  os: 'los sistemas'
}

/** Quita algo de una lista de sugerencias (clic derecho) o lo regresa ("Deshacer"). */
export async function setHiddenHandler(req: Request, res: Response): Promise<void> {
  const { list, device, name, hidden } = parse(hiddenBody, req.body)
  const byDevice = isByDevice(list)
  if (byDevice && !device) throw badRequest('Falta decir de qué aparato es la lista')
  const deviceName = byDevice ? ((await findDeviceType(device))?.name ?? device) : undefined
  if (await setHidden({ list, device: deviceName, name }, hidden)) {
    await audit({
      action: hidden ? 'list-hide' : 'list-show',
      entity: 'settings',
      summary: [`“${name}”`, hidden ? 'de' : 'a', LIST_NAMES[list], deviceName]
        .filter(Boolean)
        .join(' '),
      device: deviceOf(req)
    })
  }
  res.json({ ok: true })
}
