import { Router } from 'express'
import {
  getSettingsHandler,
  updateSettingsHandler,
  listAuditHandler
} from '../controllers/settings'

const router = Router()

router.get('/', getSettingsHandler)
router.put('/', updateSettingsHandler)
router.get('/audit', listAuditHandler)

export default router
