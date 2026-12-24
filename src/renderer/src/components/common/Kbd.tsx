import type { ReactElement, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** El letrerito de una tecla ("F2"), junto a lo que hace. */
export function Kbd({
  children,
  className
}: Readonly<{ children: ReactNode; className?: string }>): ReactElement {
  return (
    <kbd
      className={cn(
        'shrink-0 rounded border border-black/15 px-1.5 font-sans text-xs font-semibold whitespace-nowrap text-muted-foreground',
        className
      )}
    >
      {children}
    </kbd>
  )
}
