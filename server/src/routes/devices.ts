import { Router } from 'express'
import * as devices from '../controllers/devices'
import { requireAdmin } from '../services/admin'

const router = Router()

router.get('/', devices.listDevicesHandler)
router.post('/pairing-code', requireAdmin, devices.pairingCodeHandler)
router.delete('/pairing-code', devices.cancelPairingHandler)
router.delete('/:id', requireAdmin, devices.unlinkDeviceHandler)

export default router
