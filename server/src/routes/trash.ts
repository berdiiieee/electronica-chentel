import { Router } from 'express'
import { emptyTrash, listTrash, restoreFromTrash } from '../controllers/trash'
import { requireAdmin } from '../services/admin'

const router = Router()

router.get('/', listTrash)
router.post('/empty', requireAdmin, emptyTrash)
router.post('/:type/:id/restore', restoreFromTrash)

export default router
