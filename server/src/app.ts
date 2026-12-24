import express, { type Express, type RequestHandler } from 'express'
import { Prisma } from '@prisma/client'
import clientsRouter from './routes/clients'
import serviceNotesRouter from './routes/service-notes'
import deviceTypesRouter from './routes/device-types'
import noteSuggestionsRouter from './routes/note-suggestions'
import suggestionsRouter from './routes/suggestions'
import productsRouter from './routes/products'
import partsRouter from './routes/parts'
import labelsRouter from './routes/labels'
import whatsappRouter from './routes/whatsapp'
import techniciansRouter from './routes/technicians'
import trashRouter from './routes/trash'
import settingsRouter from './routes/settings'
import adminRouter from './routes/admin'
import devicesRouter from './routes/devices'
import backupRouter from './routes/backup'
import statsRouter from './routes/stats'
import { errorHandler } from './middleware/error-handler'
import { setupInitHandler, setupStatusHandler } from './controllers/setup'
import { legacyImportHandler, legacyPreviewHandler } from './controllers/legacy-import'
import { requireAdmin } from './services/admin'
import { pairHandler } from './controllers/devices'
import { eventsHandler } from './services/events'
import { getAppInfo } from './services/app-info'

// Los montos (Decimal) viajan como número, no como texto
;(Prisma.Decimal.prototype as unknown as { toJSON: () => number }).toJSON = function (
  this: Prisma.Decimal
) {
  return Number(this.toString())
}

/**
 * La misma app sirve dos canales:
 * - 'local': la ventana de la PC principal (127.0.0.1, llave de sesión).
 * - 'lan': las PCs enlazadas (HTTPS en la red del local, llave de dispositivo).
 * Lo que solo tiene sentido en uno de los dos no existe en el otro.
 */
export function createApp(opts: { auth: RequestHandler; scope: 'local' | 'lan' }): Express {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '1mb' }))
  app.use(opts.auth)

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', ...getAppInfo() })
  })

  if (opts.scope === 'local') {
    app.get('/api/setup/status', setupStatusHandler)
    app.post('/api/setup/init', setupInitHandler)
    // Programa anterior: el archivo está en esta PC (la principal), con PIN para pasar
    app.post('/api/legacy-import/preview', legacyPreviewHandler)
    app.post('/api/legacy-import/run', requireAdmin, legacyImportHandler)
  } else {
    app.post('/api/pair', pairHandler)
  }

  app.get('/api/events', eventsHandler)
  app.use('/api/clients', clientsRouter)
  app.use('/api/service-notes', serviceNotesRouter)
  app.use('/api/device-types', deviceTypesRouter)
  app.use('/api/note-suggestions', noteSuggestionsRouter)
  app.use('/api/suggestions', suggestionsRouter)
  app.use('/api/products', productsRouter)
  app.use('/api/parts', partsRouter)
  app.use('/api/labels', labelsRouter)
  app.use('/api/whatsapp', whatsappRouter)
  app.use('/api/technicians', techniciansRouter)
  app.use('/api/trash', trashRouter)
  app.use('/api/settings', settingsRouter)
  app.use('/api/admin', adminRouter)
  app.use('/api/devices', devicesRouter)
  app.use('/api/backup', backupRouter)
  app.use('/api/stats', statsRouter)

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' })
  })
  app.use(errorHandler)
  return app
}
