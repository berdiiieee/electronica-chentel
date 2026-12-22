import { Router } from 'express'
import * as admin from '../controllers/admin'
import { requireAdmin } from '../services/admin'

const router = Router()

router.get('/status', admin.adminStatusHandler)
router.post('/unlock', admin.unlockHandler)
router.post('/lock', admin.lockHandler)
router.post('/check', requireAdmin, admin.checkHandler)
router.post('/change-pin', requireAdmin, admin.changePinHandler)
router.post('/recover', admin.recoverHandler)

export default router
