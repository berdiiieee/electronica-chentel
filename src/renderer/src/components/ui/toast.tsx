import { cn } from '@/lib/utils'
import { CircleAlert, CircleCheck, X } from 'lucide-react'
import type { ReactElement } from 'react'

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
}: ToastContentProps): ReactElement {
  const isError = variant === 'destructive'
  const Icon = isError ? CircleAlert : CircleCheck
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={cn(
        'pointer-events-auto flex w-[26rem] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border-l-4 bg-card px-4 py-3.5 text-base shadow-lg ring-1 ring-black/5',
        isError ? 'border-l-destructive' : 'border-l-success'
      )}
    >
      <Icon
        className={cn('mt-0.5 size-6 shrink-0', isError ? 'text-destructive' : 'text-success')}
      />
      <div className="flex-1">
        <p className="font-semibold text-foreground">{title}</p>
        {description && <p className="mt-0.5 text-muted-foreground">{description}</p>}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso"
        className="shrink-0 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-5" />
      </button>
    </div>
  )
}
