import type { ReactElement } from 'react'
import { holdToasts, useToast } from '@/hooks/use-toast'
import { ToastContent } from './toast'

/**
 * Avisos abajo a la derecha (3 como máximo). Si una pantalla tiene una barra fija abajo
 * (Nueva nota), pone su alto en `--bottom-bar` para que el aviso no tape "Guardar".
 */
export function Toaster(): ReactElement | null {
  const { toasts, dismiss } = useToast()

  if (toasts.length === 0) return null

  return (
    <div
      data-toaster
      className="fixed right-5 z-[60] flex flex-col gap-3"
      style={{ bottom: 'calc(1.25rem + var(--bottom-bar, 0px))' }}
      onMouseEnter={() => holdToasts(true)}
      onMouseLeave={() => holdToasts(false)}
    >
      {toasts.map((t) => (
        <ToastContent
          key={t.id}
          title={t.title}
          description={t.description}
          variant={t.variant}
          count={t.count}
          action={t.action}
          onDismiss={() => dismiss(t.id)}
        />
      ))}
    </div>
  )
}
