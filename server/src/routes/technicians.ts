import { Router } from 'express'
import * as technicians from '../controllers/technicians'
import { requireAdmin } from '../services/admin'

const router = Router()

router.get('/', technicians.listTechnicians)
// Dar de alta o cambiar técnicos es del encargado (en Configuración)
router.post('/', requireAdmin, technicians.createTechnician)
router.put('/:id', requireAdmin, technicians.updateTechnician)

export default router
