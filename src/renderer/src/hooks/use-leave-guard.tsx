import type { ReactElement } from 'react'
import { useBlocker } from 'react-router-dom'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'

/**
 * Pregunta antes de salir de la pantalla si quedaron cambios sin guardar. `hasChanges` se
 * revisa al momento de salir. Hay que poner el elemento devuelto en la pantalla (uno solo
 * por pantalla: el enrutador no acepta dos).
 */
export function useLeaveGuard(hasChanges: () => boolean): ReactElement {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && hasChanges()
  )
  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      title="¿Salir sin guardar?"
      description="Los cambios que hiciste se van a perder."
      confirmLabel="Sí, salir sin guardar"
      cancelLabel="Seguir editando"
      destructive
      onConfirm={() => blocker.proceed?.()}
      onCancel={() => blocker.reset?.()}
    />
  )
}
