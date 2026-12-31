import { Router } from 'express'
import * as products from '../controllers/products.controller'

const router = Router()

router.get('/', products.listProductsHandler)
router.get('/:id', products.getProductHandler)
router.post('/', products.createProductHandler)
router.put('/:id', products.updateProductHandler)
router.post('/:id/to-parts', products.sendToPartsHandler)
router.post('/:id/from-parts', products.returnFromPartsHandler)
router.post('/:id/sell', products.sellProductHandler)
router.post('/:id/sales/:saleId/undo', products.undoSaleHandler)
router.delete('/:id', products.deleteProductHandler)

export default router
