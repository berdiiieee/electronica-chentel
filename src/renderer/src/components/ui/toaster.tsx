import { useToast } from '@/hooks/use-toast'
import { ToastContent } from './toast'

export function Toaster() {
  const { toasts, dismiss } = useToast()

  if (toasts.length === 0) return null

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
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
