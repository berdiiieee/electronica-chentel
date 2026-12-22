import { Router } from 'express'
import { listTrash, restoreFromTrash } from '../controllers/trash'

const router = Router()

router.get('/', listTrash)
router.post('/:type/:id/restore', restoreFromTrash)

export default router
