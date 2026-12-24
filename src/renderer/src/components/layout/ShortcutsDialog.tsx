import type { ReactElement } from 'react'
import { Kbd } from '@/components/common/Kbd'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { HELP_KEY, MAIN_KEY, SECTIONS } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'

interface Row {
  keys: string[]
  what: string
}

const GO: Row[] = SECTIONS.map((s) => ({ keys: [s.key], what: s.label }))
const ANYWHERE: Row[] = [
  { keys: [MAIN_KEY], what: 'Presiona el botón negro: guardar, marcar como listo, entregar…' },
  { keys: ['Esc'], what: 'Cierra lo que está abierto o regresa' },
  { keys: ['Ctrl', 'P'], what: 'Imprime la etiqueta de la nota abierta' },
  { keys: ['Ctrl', 'F'], what: 'Busca en esta pantalla' }
]
const LISTS: Row[] = [
  { keys: ['↓', '↑'], what: 'Bajan del buscador a los renglones y pasan de uno a otro' },
  { keys: ['Enter'], what: 'Abre o elige; al llenar una nota, pasa al siguiente campo' },
  { keys: ['Clic derecho'], what: 'Quita algo de una lista de sugerencias' }
]

/** Todos los atajos de teclado (F1, o el botón junto a Configuración). */
export function ShortcutsDialog({ onClose }: Readonly<{ onClose: () => void }>): ReactElement {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Atajos de teclado</DialogTitle>
          <DialogDescription className="text-base">
            No hay que aprendérselos: cada tecla sale junto a lo que hace.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-10">
          <Group title="Ir a…" rows={GO} keysClass="w-12" />
          <div className="flex flex-col gap-5">
            <Group title="En cualquier pantalla" rows={ANYWHERE} keysClass="w-32" />
            <Group title="En las listas" rows={LISTS} keysClass="w-32" />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          La misma tecla otra vez pone el cursor en el buscador. En algunas laptops hay que apretar
          también <Kbd>Fn</Kbd>. Esta lista se abre y se cierra con <Kbd>{HELP_KEY}</Kbd>.
        </p>
        {/* Con letra grande no cabe todo: "Cerrar" se queda a la vista */}
        <DialogFooter className="sticky -bottom-6">
          <Button variant="outline" size="lg" autoFocus onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Group({
  title,
  rows,
  keysClass
}: Readonly<{
  title: string
  rows: Row[]
  /** Ancho de la columna de las teclas */
  keysClass: string
}>): ReactElement {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-base font-bold text-foreground">{title}</h3>
      <dl className="flex flex-col">
        {rows.map((r) => (
          <div
            key={r.what}
            className="flex items-center gap-4 border-b border-border py-1.5 last:border-b-0"
          >
            <dt className={cn('flex shrink-0 items-center gap-1', keysClass)}>
              {r.keys.map((k) => (
                <Kbd key={k} className="px-2 py-0.5 text-sm text-foreground">
                  {k}
                </Kbd>
              ))}
            </dt>
            <dd className="min-w-0 text-base text-foreground">{r.what}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
