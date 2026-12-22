import { Router } from 'express'
import * as notes from '../controllers/service-notes'

const router = Router()

router.get('/', notes.listNotes)
router.get('/counts', notes.countNotes)
router.get('/:id', notes.getNote)
router.post('/', notes.createNote)
router.put('/:id', notes.updateNote)
router.post('/:id/deliver', notes.deliverNote)
router.post('/:id/warranty', notes.createWarrantyNote)
router.post('/:id/notify', notes.notifyClient)
router.post('/:id/send-received', notes.resendReceivedMessage)
router.delete('/:id', notes.deleteNote)

export default router
