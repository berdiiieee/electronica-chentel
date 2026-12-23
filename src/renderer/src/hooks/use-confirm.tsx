import { useCallback, useState, type ReactElement } from 'react'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'

export interface ConfirmOptions {
  title: string
  description?: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
}

/**
 * Confirmación con el estilo de la app, usable como `if (!(await confirm({...}))) return`.
 * Hay que poner el elemento devuelto en la pantalla.
 */
export function useConfirm(): [ReactElement, (options: ConfirmOptions) => Promise<boolean>] {
  const [pending, setPending] = useState<
    (ConfirmOptions & { resolve: (ok: boolean) => void }) | null
  >(null)

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    []
  )

  const close = (ok: boolean): void => {
    pending?.resolve(ok)
    setPending(null)
  }

  const element = (
    <ConfirmDialog
      open={!!pending}
      title={pending?.title ?? ''}
      description={pending?.description}
      confirmLabel={pending?.confirmLabel ?? 'Aceptar'}
      cancelLabel={pending?.cancelLabel}
      destructive={pending?.destructive}
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    />
  )
  return [element, confirm]
}
