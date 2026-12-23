import { Router } from 'express'
import * as labels from '../controllers/labels'

const router = Router()

router.get('/', labels.listLabelsHandler)
router.get('/note', labels.noteLabelsHandler)
router.post('/', labels.saveLabelHandler)
router.delete('/:id', labels.forgetLabelHandler)

export default router
