import { Router } from 'express'
import * as backup from '../controllers/backup'
import { requireAdmin } from '../services/admin'

const router = Router()

router.get('/status', backup.statusHandler)
router.post('/setup', requireAdmin, backup.setupHandler)
router.post('/unlock', requireAdmin, backup.unlockHandler)
router.post('/run', backup.runHandler)
router.put('/folder', requireAdmin, backup.folderHandler)
router.post('/password', requireAdmin, backup.passwordHandler)
router.post('/new-recovery', requireAdmin, backup.newRecoveryHandler)
router.get('/latest', backup.latestHandler)
router.post('/remote-copy', backup.remoteCopyHandler)
router.post('/restored', backup.restoredHandler)

export default router
