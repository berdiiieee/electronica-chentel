import { Router } from 'express'
import { requireAdmin } from '../services/admin'
import { statsHandler } from '../controllers/stats'

const router = Router()

// Las cuentas del negocio piden el PIN del encargado
router.get('/', requireAdmin, statsHandler)

export default router
