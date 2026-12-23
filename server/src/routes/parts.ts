import { Router } from 'express'
import * as parts from '../controllers/parts.controller'

const router = Router()

router.get('/', parts.listPartsHandler)
router.post('/consume', parts.consumePartsHandler)
router.post('/uses/undo', parts.undoUsesHandler)
router.get('/:id', parts.getPartHandler)
router.post('/', parts.createPartHandler)
router.put('/:id', parts.updatePartHandler)
router.post('/:id/use', parts.consumePartHandler)
router.delete('/:id', parts.deletePartHandler)

export default router
