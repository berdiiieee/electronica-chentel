import type { ReactElement } from 'react'
import { RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InfoBar } from './InfoBar'

/**
 * Algo no cargó: qué pasó y un botón para intentarlo otra vez. Va en lugar de la lista vacía:
 * decir "no hay nada" cuando no se pudo leer sería mentira.
 */
export function LoadError({
  error,
  onRetry
}: Readonly<{ error: string; onRetry: () => void }>): ReactElement {
  return (
    <InfoBar
      tone="error"
      action={
        <Button variant="outline" onClick={onRetry}>
          <RotateCw aria-hidden /> Intentar otra vez
        </Button>
      }
    >
      {error}
    </InfoBar>
  )
}
