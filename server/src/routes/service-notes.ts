import { Router } from 'express'
import * as notes from '../controllers/service-notes'

const router = Router()

router.get('/', notes.listNotes)
router.get('/counts', notes.countNotes)
router.get('/reminders', notes.listReminders)
router.get('/:id', notes.getNote)
router.post('/', notes.createNote)
router.put('/:id', notes.updateNote)
router.put('/:id/contact', notes.updateNoteContact)
router.delete('/:id', notes.deleteNote)

// Aparatos de la nota (ID-1012-A, ID-1012-B…)
router.put('/:id/items/:itemId', notes.updateItem)
router.delete('/:id/items/:itemId', notes.removeItem)
router.post('/:id/items/:itemId/ready', notes.markItemReady)

router.post('/:id/notify', notes.notifyClient)
router.post('/:id/remind', notes.remindClient)
router.put('/:id/deposit', notes.updateDeposit)
router.post('/:id/items/:itemId/keep', notes.keepInShop)
router.post('/:id/deliver', notes.deliverNote)
router.post('/:id/warranty', notes.createWarrantyNote)
router.post('/:id/send-received', notes.resendReceivedMessage)
router.post('/:id/messages/:messageId/retry', notes.retryMessage)

export default router
