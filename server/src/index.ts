import { Prisma } from '@prisma/client'
import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import clientsRouter from './routes/clients'
import serviceNotesRouter from './routes/service-notes'
import deviceTypesRouter from './routes/device-types'
import noteSuggestionsRouter from './routes/note-suggestions'
import productsRouter from './routes/products'
import partsRouter from './routes/parts'
import whatsappRouter from './routes/whatsapp'
import techniciansRouter from './routes/technicians'
import { whatsappService } from './services/whatsapp.service'
import { errorHandler } from './middleware/error-handler'

// Serialize Prisma Decimal as number instead of string
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(Prisma.Decimal.prototype as any).toJSON = function () {
  return Number(this.toString())
}

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3001

app.use(cors())
app.use(express.json())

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

app.use(errorHandler)

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})

whatsappService
  .start()
  .catch((err) => console.error('Error iniciando WhatsApp:', err))

export default app
