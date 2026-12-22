import type { ChentelBridge } from './index'

declare global {
  interface Window {
    chentel: ChentelBridge
  }
}
