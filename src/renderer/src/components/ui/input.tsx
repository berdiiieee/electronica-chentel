import * as React from 'react'

import { cn } from '@/lib/utils'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      autoComplete="off"
      data-slot="input"
      className={cn(
        'h-11 w-full min-w-0 rounded-lg border border-black/[0.09] bg-card px-3.5 text-base text-foreground shadow-[inset_0_-1px_0_#8a8a8a] transition-[color,box-shadow,background] outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-[#8a8a8a] hover:bg-[#fbfbfb] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:bg-card focus-visible:shadow-[inset_0_-2px_0_var(--color-primary)] focus-visible:outline-none',
        'aria-invalid:border-destructive aria-invalid:shadow-[inset_0_-2px_0_var(--color-destructive)]',
        className
      )}
      {...props}
    />
  )
}

export { Input }
