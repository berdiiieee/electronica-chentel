import { Router } from 'express'
import { getNoteSuggestions, createNoteSuggestion } from '../controllers/note-suggestions'

const router = Router()

router.get('/', getNoteSuggestions)
router.post('/', createNoteSuggestion)

export default router
