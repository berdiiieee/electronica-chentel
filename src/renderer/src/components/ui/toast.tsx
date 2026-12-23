import { cn } from '@/lib/utils'
import { CircleAlert, CircleCheck, X } from 'lucide-react'
import type { ReactElement } from 'react'

interface ToastContentProps {
  title: string
  description?: string
  variant?: 'default' | 'destructive'
  /** Veces que llegó el mismo aviso seguido */
  count?: number
  /** Botón del aviso ("Deshacer"); al usarlo el aviso se cierra */
  action?: { label: string; onClick: () => void }
  onDismiss: () => void
}

export function ToastContent({
  title,
  description,
  variant = 'default',
  count = 1,
  action,
  onDismiss
}: ToastContentProps): ReactElement {
  const isError = variant === 'destructive'
  const Icon = isError ? CircleAlert : CircleCheck
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={cn(
        // Como las notificaciones de Windows 11: tarjeta clara que flota, el ícono dice si salió bien
        'pointer-events-auto flex w-[26rem] max-w-[calc(100vw-2rem)] animate-[toast-in_180ms_ease-out] items-start gap-3 rounded-xl border bg-card px-4 py-3.5 text-base shadow-xl',
        isError ? 'border-destructive/40' : 'border-black/10'
      )}
    >
      <Icon
        className={cn('mt-0.5 size-6 shrink-0', isError ? 'text-destructive' : 'text-success')}
      />
      <div className="flex-1">
        <p className="font-semibold text-foreground">
          {title}
          {count > 1 && (
            <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-sm font-bold text-muted-foreground">
              ×{count}
            </span>
          )}
        </p>
        {description && <p className="mt-0.5 text-muted-foreground">{description}</p>}
        {action && (
          <button
            type="button"
            onClick={() => {
              action.onClick()
              onDismiss()
            }}
            className="mt-2 inline-flex h-10 cursor-pointer items-center rounded-lg border border-black/[0.09] border-b-black/[0.2] bg-card px-4 font-semibold text-foreground transition-colors hover:bg-[#f9f9f9]"
          >
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso"
        className="-m-1 shrink-0 cursor-pointer rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-5" />
      </button>
    </div>
  )
}
