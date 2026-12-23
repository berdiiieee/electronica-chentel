import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Loader2, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Un intento de conexión tarda hasta 5 s en darse por vencido; se espera un poco más */
const TRY_MS = 6000

/**
 * Pide otro intento y lo dice: "Intentando…" y, si todo sigue igual, por qué. Si el intento
 * sale bien, la pantalla cambia sola y este botón desaparece.
 */
export function RetryButton({
  label,
  stillText,
  variant = 'default'
}: Readonly<{
  label: string
  /** Lo que se dice cuando el intento no cambió nada */
  stillText: string
  variant?: 'default' | 'outline'
}>): ReactElement {
  const [state, setState] = useState<'idle' | 'trying' | 'still'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  function run(): void {
    setState('trying')
    void window.chentel.retry()
    timer.current = setTimeout(() => setState('still'), TRY_MS)
  }

  const trying = state === 'trying'
  return (
    <>
      <p className="min-w-0 flex-1 text-left text-base text-muted-foreground" aria-live="polite">
        {state === 'still' && stillText}
      </p>
      <Button size="lg" variant={variant} onClick={run} disabled={trying}>
        {trying ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCw aria-hidden />}
        {trying ? 'Intentando…' : label}
      </Button>
    </>
  )
}
