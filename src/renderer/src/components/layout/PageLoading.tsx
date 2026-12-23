import type { ReactElement } from 'react'
import { Loader2 } from 'lucide-react'
import { pageClass } from './page-layout'

/** Mientras llega lo de la pantalla (una nota, un cliente) */
export function PageLoading({ text }: Readonly<{ text: string }>): ReactElement {
  return (
    <div className={pageClass('detail')}>
      <p role="status" className="flex items-center gap-2 py-10 text-lg text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-hidden /> {text}
      </p>
    </div>
  )
}
