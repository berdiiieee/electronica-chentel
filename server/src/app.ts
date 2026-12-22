import express, { type Express } from 'express'
import { Prisma } from '@prisma/client'
import clientsRouter from './routes/clients'
import serviceNotesRouter from './routes/service-notes'
import deviceTypesRouter from './routes/device-types'
import noteSuggestionsRouter from './routes/note-suggestions'
import productsRouter from './routes/products'
import partsRouter from './routes/parts'
import whatsappRouter from './routes/whatsapp'
import techniciansRouter from './routes/technicians'
import trashRouter from './routes/trash'
import settingsRouter from './routes/settings'
import { errorHandler } from './middleware/error-handler'
import { requireApiToken } from './middleware/auth'

// Los montos (Decimal) viajan como número, no como texto
;(Prisma.Decimal.prototype as unknown as { toJSON: () => number }).toJSON = function (
  this: Prisma.Decimal
) {
  return Number(this.toString())
}

export function createApp(opts: { apiToken: string; deviceName: string }): Express {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '1mb' }))
  app.use(requireApiToken(opts.apiToken, opts.deviceName))

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.use('/api/clients', clientsRouter)
  app.use('/api/service-notes', serviceNotesRouter)
  app.use('/api/device-types', deviceTypesRouter)
  app.use('/api/note-suggestions', noteSuggestionsRouter)
  app.use('/api/products', productsRouter)
  app.use('/api/parts', partsRouter)
  app.use('/api/whatsapp', whatsappRouter)
  app.use('/api/technicians', techniciansRouter)
  app.use('/api/trash', trashRouter)
  app.use('/api/settings', settingsRouter)

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' })
  })
  app.use(errorHandler)
  return app
}
