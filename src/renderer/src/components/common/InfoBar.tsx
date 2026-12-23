import type { ReactElement, ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export type InfoBarTone = 'info' | 'success' | 'warning' | 'error'

const TONES: Record<InfoBarTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: 'border-black/[0.08] bg-[#f7f7f7]', icon: 'text-[#5c5c5c]', Icon: Info },
  success: { box: 'border-[#0f7b0f]/20 bg-[#dff6dd]', icon: 'text-[#0f7b0f]', Icon: CircleCheck },
  warning: {
    box: 'border-[#9d5d00]/25 bg-[#fff4ce]',
    icon: 'text-[#9d5d00]',
    Icon: TriangleAlert
  },
  error: { box: 'border-[#c42b1c]/25 bg-[#fde7e9]', icon: 'text-[#c42b1c]', Icon: CircleAlert }
}

/**
 * Barra de estado como la de Windows 11 (InfoBar): ícono, título en negritas, el mensaje,
 * un botón opcional y, si se puede, la "×" para cerrarla. Para avisos que se quedan a la
 * vista mientras sigan siendo ciertos (respaldos apagados, versión nueva, advertencias).
 */
export function InfoBar({
  tone = 'info',
  title,
  children,
  action,
  onClose,
  icon,
  details,
  className,
  live = true
}: Readonly<{
  tone?: InfoBarTone
  title?: ReactNode
  children?: ReactNode
  action?: ReactNode
  onClose?: () => void
  /** Otro ícono (por ejemplo, una flecha de actualización) */
  icon?: ReactNode
  /** Lo que va debajo del mensaje: una lista, botones */
  details?: ReactNode
  className?: string
  /** Se anuncia al lector de pantalla cuando aparece */
  live?: boolean
}>): ReactElement {
  const t = TONES[tone]
  return (
    <div
      role={live ? (tone === 'error' ? 'alert' : 'status') : undefined}
      className={cn(
        'flex flex-col gap-2 rounded-lg border px-4 py-2.5 text-left text-base text-foreground',
        t.box,
        className
      )}
    >
      <div className="flex items-center gap-3">
        <span className={cn('shrink-0 [&_svg]:size-5', t.icon)} aria-hidden>
          {icon ?? <t.Icon />}
        </span>
        <p className="min-w-0 flex-1">
          {title && <span className="mr-2 font-semibold">{title}</span>}
          {children}
        </p>
        {action}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar aviso"
            className="-mr-1 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>
      {details && <div className="pl-8">{details}</div>}
    </div>
  )
}
