import { Router } from 'express'
import * as whatsapp from '../controllers/whatsapp.controller'

const router = Router()

router.get('/status', whatsapp.getStatusHandler)
router.post('/start', whatsapp.startHandler)
router.post('/disconnect', whatsapp.disconnectHandler)
router.post('/test', whatsapp.testHandler)

export default router
