import type { ReactElement } from 'react'
import { cn } from '@/lib/utils'
import { getNoteStatusInfo } from '@/lib/status'

/**
 * Etiqueta de estado con color + ícono + palabra. `iconOnly`: sin espacio (ventana chica o
 * letra muy grande) queda solo el ícono con su color; la palabra sale al pasar el mouse.
 */
export function StatusBadge({
  status,
  iconOnly = false,
  className
}: Readonly<{ status: string; iconOnly?: boolean; className?: string }>): ReactElement {
  const info = getNoteStatusInfo(status)
  const Icon = info.icon
  if (iconOnly)
    return (
      <span
        title={info.label}
        className={cn(
          'relative inline-flex size-8 items-center justify-center rounded-full border',
          info.className,
          className
        )}
      >
        <Icon className="size-4.5" aria-hidden />
        <span className="sr-only">{info.label}</span>
      </span>
    )
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap',
        info.className,
        className
      )}
    >
      <Icon className="size-4" aria-hidden />
      {info.label}
    </span>
  )
}
