import { Router } from 'express'
import * as clients from '../controllers/clients'

const router = Router()

router.get('/', clients.listClients)
router.get('/search', clients.searchClientsHandler)
router.get('/:id', clients.getClient)
router.post('/', clients.createClient)
router.put('/:id', clients.updateClient)
router.delete('/:id', clients.deleteClient)
router.post('/:id/merge', clients.mergeClient)
router.post('/:id/phones', clients.addClientPhone)
router.delete('/:id/phones/:phoneId', clients.removeClientPhone)
router.post('/:id/phones/:phoneId/main', clients.makeMainPhone)

export default router
