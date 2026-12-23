import { Router } from 'express'
import { requireAdmin } from '../services/admin'
import {
  getSettingsHandler,
  updateSettingsHandler,
  listAuditHandler
} from '../controllers/settings'

const router = Router()

// Leer la configuración sí puede cualquiera (la usan las notas); cambiarla y ver el
// historial es del encargado
router.get('/', getSettingsHandler)
router.put('/', requireAdmin, updateSettingsHandler)
router.get('/audit', requireAdmin, listAuditHandler)

export default router
