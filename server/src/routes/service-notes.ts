import { Router } from 'express'
import * as notes from '../controllers/service-notes'
import * as messages from '../controllers/note-messages'
import * as corrections from '../controllers/note-corrections'
import * as bulk from '../controllers/note-bulk'

const router = Router()

router.get('/', notes.listNotes)
router.get('/counts', notes.countNotes)
router.get('/pending', notes.pendingNotes)
router.get('/reminders', messages.listReminders)
router.get('/failed-notices', messages.listFailedNotices)
router.post('/close', bulk.closeNotes)
router.post('/undo/:undoId', bulk.undoLast)
router.get('/:id', notes.getNote)
router.post('/', notes.createNote)
router.put('/:id/correct', notes.correctNote)
router.put('/:id/contact', notes.updateNoteContact)
router.delete('/:id', notes.deleteNote)

// Aparatos de la nota (ID-1012-A, ID-1012-B…)
router.put('/:id/items/:itemId', notes.updateItem)
router.delete('/:id/items/:itemId', notes.removeItem)
router.post('/:id/items/:itemId/ready', notes.markItemReady)

router.post('/:id/notify', messages.notifyClient)
router.post('/:id/remind', messages.remindClient)
router.put('/:id/deposit', notes.updateDeposit)
router.post('/:id/items/:itemId/keep', notes.keepInShop)
router.post('/:id/deposit/returned', corrections.depositReturned)
router.post('/:id/deliver', notes.deliverNote)
router.post('/:id/undo-deliver', corrections.undoDeliver)
router.post('/:id/warranty', notes.createWarrantyNote)

// WhatsApp de la nota
router.post('/:id/send-received', messages.resendReceivedMessage)
router.get('/:id/manual-texts', messages.listManualTexts)
router.post('/:id/messages/manual', messages.saveManualMessage)
router.post('/:id/messages/:messageId/retry', messages.retryMessage)
router.post('/:id/messages/:messageId/switch-country', messages.switchCountry)
router.post('/:id/messages/:messageId/dismiss', messages.dismissMessage)
router.post('/:id/messages/:messageId/hold', messages.holdMessage)
router.post('/:id/messages/:messageId/confirm-manual', messages.confirmManual)

export default router
