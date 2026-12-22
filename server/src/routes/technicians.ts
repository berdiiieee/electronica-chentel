import { Router } from 'express'
import * as technicians from '../controllers/technicians'

const router = Router()

router.get('/', technicians.listTechnicians)
router.post('/', technicians.createTechnician)
router.put('/:id', technicians.updateTechnician)

export default router
