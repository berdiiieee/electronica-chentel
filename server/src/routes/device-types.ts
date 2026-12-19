import { Router } from 'express'
import {
  getDeviceTypes,
  createDeviceType,
  addBrand,
  addDefect,
  deleteDeviceType,
  deleteBrand,
  deleteDefect
} from '../controllers/device-types'

const router = Router()

router.get('/', getDeviceTypes)
router.post('/', createDeviceType)
router.post('/:name/brands', addBrand)
router.post('/:name/defects', addDefect)
router.delete('/:name', deleteDeviceType)
router.delete('/:name/brands/:brand', deleteBrand)
router.delete('/:name/defects/:defect', deleteDefect)

export default router
