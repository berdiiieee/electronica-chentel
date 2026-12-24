import { Router } from 'express'
import { listHiddenHandler, setHiddenHandler } from '../controllers/suggestions'

const router = Router()

router.get('/hidden', listHiddenHandler)
router.put('/hidden', setHiddenHandler)

export default router
