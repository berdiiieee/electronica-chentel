import { Router } from 'express'
import * as whatsapp from '../controllers/whatsapp.controller'
import { requireAdmin } from '../services/admin'

const router = Router()

router.get('/status', whatsapp.getStatusHandler)
router.post('/start', requireAdmin, whatsapp.startHandler)
router.post('/disconnect', requireAdmin, whatsapp.disconnectHandler)
router.post('/test', whatsapp.testHandler)

export default router
