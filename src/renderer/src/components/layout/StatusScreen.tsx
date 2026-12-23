import type { ReactElement, ReactNode } from 'react'
import { Wrench, type LucideIcon } from 'lucide-react'
import { Toaster } from '@/components/ui/toaster'
import { cn } from '@/lib/utils'

const TONES = {
  neutral: 'bg-black/[0.05] text-foreground',
  warning: 'bg-[#fff4ce] text-[#9d5d00]',
  error: 'bg-[#fde7e9] text-[#c42b1c]'
} as const

/**
 * Pantalla completa con un solo asunto (sin la PC principal, versiones distintas, falla al
 * iniciar): una ventana al centro como los diálogos de Windows 11, con qué pasa, qué hacer
 * y los botones en la franja de abajo.
 */
export function StatusScreen({
  icon: Icon,
  tone = 'neutral',
  title,
  children,
  actions
}: Readonly<{
  icon: LucideIcon
  tone?: keyof typeof TONES
  title: string
  children: ReactNode
  actions?: ReactNode
}>): ReactElement {
  return (
    <div className="flex h-screen flex-col items-center overflow-auto bg-background px-8 py-8">
      <section className="my-auto w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-card shadow-lg">
        <div className="flex gap-5 px-7 py-7">
          <span
            className={cn(
              'flex size-14 shrink-0 items-center justify-center rounded-full',
              TONES[tone]
            )}
            aria-hidden
          >
            <Icon className="size-7" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <h1 className="font-display text-2xl leading-tight font-semibold">{title}</h1>
            <div className="flex flex-col gap-4 text-lg text-muted-foreground">{children}</div>
          </div>
        </div>
        {actions && (
          <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-border bg-background px-7 py-5">
            {actions}
          </footer>
        )}
      </section>
      {/* La app normal no está en pantalla: aquí se ven los avisos ("No se pudo instalar") */}
      <Toaster />
    </div>
  )
}

/** "Iniciando…": el logo, lo que está pasando y la barrita que va y viene. */
export function StartingScreen({ text }: Readonly<{ text: string }>): ReactElement {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-7 bg-background px-8 text-center">
      <span className="flex size-20 items-center justify-center rounded-2xl bg-brand text-brand-foreground">
        <Wrench className="size-10" aria-hidden />
      </span>
      <p className="font-display text-xl font-semibold" role="status">
        {text}
      </p>
      <div className="h-1 w-64 overflow-hidden rounded-full bg-black/10" aria-hidden>
        <div className="h-full w-1/2 origin-left animate-indeterminate rounded-full bg-primary" />
      </div>
    </div>
  )
}
