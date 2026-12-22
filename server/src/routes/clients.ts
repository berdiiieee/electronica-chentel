import { Router } from 'express'
import * as clients from '../controllers/clients'

const router = Router()

router.get('/', clients.listClients)
router.post('/', clients.createClient)
router.put('/:id', clients.updateClient)
router.delete('/:id', clients.deleteClient)

export default router
