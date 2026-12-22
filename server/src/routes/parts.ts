import { Router } from 'express'
import * as parts from '../controllers/parts.controller'

const router = Router()

router.get('/', parts.listPartsHandler)
router.get('/:id', parts.getPartHandler)
router.post('/', parts.createPartHandler)
router.put('/:id', parts.updatePartHandler)
router.delete('/:id', parts.deletePartHandler)

export default router
