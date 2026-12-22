import type { ReactElement } from 'react'
import { cn } from '@/lib/utils'
import { getNoteStatusInfo } from '@/lib/status'

/** Etiqueta de estado con color + ícono + palabra. */
export function StatusBadge({
  status,
  className
}: Readonly<{ status: string; className?: string }>): ReactElement {
  const info = getNoteStatusInfo(status)
  const Icon = info.icon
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
