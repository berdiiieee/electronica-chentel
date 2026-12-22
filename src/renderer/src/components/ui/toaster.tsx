import type { ReactElement } from 'react'
import { useToast } from '@/hooks/use-toast'
import { ToastContent } from './toast'

export function Toaster(): ReactElement | null {
  const { toasts, dismiss } = useToast()

  if (toasts.length === 0) return null

  return (
    <div className="fixed right-5 bottom-5 z-[60] flex flex-col gap-3">
      {toasts.map((t) => (
        <ToastContent
          key={t.id}
          title={t.title}
          description={t.description}
          variant={t.variant}
          onDismiss={() => dismiss(t.id)}
        />
      ))}
    </div>
  )
}
