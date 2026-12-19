import { cn } from '@/lib/utils'
import { X } from 'lucide-react'

interface ToastContentProps {
  title: string
  description?: string
  variant?: 'default' | 'destructive'
  onDismiss: () => void
}

export function ToastContent({
  title,
  description,
  variant = 'default',
  onDismiss
}: ToastContentProps) {
  return (
    <div
      className={cn(
        'pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg',
        variant === 'destructive'
          ? 'border-red-200 bg-red-50 text-red-700'
          : 'border-border bg-card text-foreground'
      )}
    >
      <div className="flex-1">
        <p className="font-medium">{title}</p>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      <button
        onClick={onDismiss}
        className="shrink-0 rounded-md p-0.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
