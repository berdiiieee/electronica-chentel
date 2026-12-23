import type { ReactElement } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Página de la última versión publicada (el instalador se baja de ahí). */
export const RELEASES_URL = 'https://github.com/berdiiieee/electronica-chentel/releases/latest'

/**
 * Por qué no se pudo actualizar, con el error real en chiquito (para soporte) y la salida
 * de emergencia: bajar el instalador a mano. Se abre en el navegador de Windows.
 */
export function UpdateError({
  message,
  detail,
  large = false
}: Readonly<{ message: string; detail?: string; large?: boolean }>): ReactElement {
  return (
    <div className="flex max-w-xl flex-col gap-2">
      <p className={`${large ? 'text-lg' : 'text-base'} font-semibold text-warning`}>{message}</p>
      {detail && (
        <p className="break-words text-sm text-muted-foreground">
          Detalle: <span className="font-mono">{detail}</span>
        </p>
      )}
      <div>
        <Button variant="outline" asChild>
          <a href={RELEASES_URL} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden /> Bajar el instalador a mano
          </a>
        </Button>
      </div>
    </div>
  )
}
