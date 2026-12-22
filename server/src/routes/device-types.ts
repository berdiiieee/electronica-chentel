import { Router } from 'express'
import {
  getDeviceTypes,
  getDeviceTypeSuggestions,
  createDeviceType,
  addBrand,
  addDefect,
  deleteDeviceType,
  deleteBrand,
  deleteDefect
} from '../controllers/device-types'

const router = Router()

router.get('/', getDeviceTypes)
router.get('/:name/suggestions', getDeviceTypeSuggestions)
router.post('/', createDeviceType)
router.post('/:name/brands', addBrand)
router.post('/:name/defects', addDefect)
router.delete('/:name', deleteDeviceType)
router.delete('/:name/brands/:brand', deleteBrand)
router.delete('/:name/defects/:defect', deleteDefect)

export default router
