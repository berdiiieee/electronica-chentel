import * as React from 'react'
import { Switch as SwitchPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>): React.ReactElement {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'group/switch peer inline-flex h-6 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=unchecked]:border-[#5c5c5c] data-[state=unchecked]:bg-black/[0.02] hover:data-[state=unchecked]:bg-black/[0.06] hover:data-[state=checked]:bg-primary-hover',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-3.5 rounded-full transition-[transform,width,height] group-hover/switch:size-4 data-[state=checked]:translate-x-[1.6rem] data-[state=checked]:bg-white data-[state=unchecked]:translate-x-1 data-[state=unchecked]:bg-[#5c5c5c]" />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
