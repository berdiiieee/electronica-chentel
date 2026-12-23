import type { ReactElement } from 'react'
import { Pencil, Printer, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'
import { LABEL_KIND_NAME, labelSummary, type SavedLabel } from '@/lib/labels'
import { LABEL_ICONS } from './label-icons'

/** Las últimas 5 impresas: otra igual con un clic, o pasarla a los campos para cambiarle algo. */
export function RecentLabels({
  labels,
  busy,
  onPrint,
  onUse,
  onForget
}: Readonly<{
  labels: SavedLabel[]
  busy: boolean
  onPrint: (saved: SavedLabel) => void
  onUse: (saved: SavedLabel) => void
  onForget: (saved: SavedLabel) => void
}>): ReactElement | null {
  if (labels.length === 0) return null
  return (
    <section aria-labelledby="recent-labels" className="flex flex-col gap-2">
      <h2 id="recent-labels" className="text-base font-semibold">
        Últimas etiquetas
      </h2>
      <ul className="flex flex-col gap-1.5">
        {labels.map((saved) => {
          const Icon = LABEL_ICONS[saved.label.kind]
          const { title, detail, password } = labelSummary(saved.label)
          return (
            <li
              key={saved.id}
              className="flex items-center gap-4 rounded-xl border border-border bg-card py-2.5 pr-2.5 pl-4"
            >
              <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base">
                  <span className="font-semibold">{title}</span>
                  {detail && <span> · {detail}</span>}
                  {password && (
                    <span>
                      {' · Clave: '}
                      <span className="font-mono">{password}</span>
                    </span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {LABEL_KIND_NAME[saved.label.kind]} · {formatDateTime(saved.printedAt)}
                </p>
              </div>
              <Button variant="outline" disabled={busy} onClick={() => onPrint(saved)}>
                <Printer aria-hidden /> Imprimir otra
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => onUse(saved)}>
                <Pencil aria-hidden /> Cambiar algo
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={busy}
                title="Quitar de la lista"
                aria-label={`Quitar de la lista: ${title}`}
                onClick={() => onForget(saved)}
              >
                <X aria-hidden />
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
