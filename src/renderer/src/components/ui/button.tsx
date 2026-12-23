import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg text-base font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        // Acción principal de la pantalla (una sola por pantalla)
        default:
          'border border-black/10 bg-primary text-primary-foreground hover:bg-primary-hover active:bg-[#4a4a4a]',
        // Acciones peligrosas: contorno rojo para no confundirse con la principal
        destructive:
          'border-2 border-destructive bg-card text-destructive hover:bg-destructive hover:text-destructive-foreground',
        outline:
          'border border-black/[0.09] border-b-black/[0.2] bg-card text-foreground hover:bg-[#f9f9f9] active:bg-[#f5f5f5] active:text-foreground/80',
        secondary: 'bg-black/[0.05] text-secondary-foreground hover:bg-black/[0.08]',
        ghost: 'text-foreground hover:bg-accent',
        link: 'text-primary underline-offset-4 hover:underline'
      },
      size: {
        default: 'h-11 px-5 has-[>svg]:px-4',
        xs: "h-8 gap-1 px-2.5 text-sm has-[>svg]:px-2 [&_svg:not([class*='size-'])]:size-4",
        sm: "h-9 gap-1.5 px-3.5 text-sm has-[>svg]:px-3 [&_svg:not([class*='size-'])]:size-4",
        lg: 'h-14 px-8 text-lg has-[>svg]:px-6',
        icon: 'size-11',
        'icon-xs': "size-8 [&_svg:not([class*='size-'])]:size-4",
        'icon-sm': 'size-9',
        'icon-lg': 'size-14'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : 'button'

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
