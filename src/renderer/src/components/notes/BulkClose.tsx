import { useState, type ReactElement, type ReactNode } from 'react'
import { Archive, History, PackageCheck, Trash2, type LucideIcon } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { joinEs, OLD_IN_SHOP_DAYS } from '@/lib/notes'
import { undoMark } from '@/lib/undo'
import type { ServiceNote } from '@/types'

type Action = 'delivered' | 'kept' | 'trash'

const LOOK: Record<
  Action,
  {
    icon: LucideIcon
    label: string
    /** Con una sola nota: "Ya se entregó" */
    single: string
    ask: (many: string, one: boolean) => string
    explain: ReactNode
  }
> = {
  delivered: {
    icon: PackageCheck,
    label: 'Ya se entregaron',
    single: 'Ya se entregó',
    ask: (many, one) => `¿Ya ${one ? 'se entregó' : 'se entregaron'} ${many}?`,
    explain:
      'Queda con la fecha en que estuvo listo cada aparato (o en que llegó). No cuenta en lo cobrado hoy, no lleva garantía y no se manda WhatsApp.'
  },
  kept: {
    icon: Archive,
    label: 'Se quedaron en el taller',
    single: 'Se quedó en el taller',
    ask: (many, one) => `¿${one ? 'Se quedó' : 'Se quedaron'} en el taller ${many}?`,
    explain: 'Ya no cuenta como pendiente: el cliente no vino, no contesta o lo dejó.'
  },
  trash: {
    icon: Trash2,
    label: 'Papelera',
    single: 'Papelera',
    ask: (many) => `¿Mandar ${many} a la Papelera?`,
    explain: 'Se puede recuperar desde Configuración → Papelera.'
  }
}

/** Se dicen algunos ID, para revisar que sí son esas */
const SHOWN = 6

/**
 * Pestaña "+90 días": marcar varias y ponerlas al corriente de una vez. Sin nada marcado explica
 * para qué es; al marcar, el mismo renglón enseña los botones.
 */
export function BulkClose({
  marked,
  onDone
}: Readonly<{ marked: ServiceNote[]; onDone: () => void }>): ReactElement {
  const [asking, setAsking] = useState<Action | null>(null)
  const [toProducts, setToProducts] = useState(true)
  const [busy, setBusy] = useState(false)

  if (marked.length === 0)
    return (
      <InfoBar live={false} icon={<History />}>
        Equipos sin entregar que llegaron hace más de {OLD_IN_SHOP_DAYS} días. Muchos ya se
        entregaron sin marcarlos o los dejaron: <b>marca las casillas</b> de los que sean iguales y
        ponlos al corriente juntos.
      </InfoBar>
    )

  const one = marked.length === 1
  const many = one ? `la nota ${marked[0].ticketNumber}` : `estas ${marked.length} notas`
  const nameOf = (action: Action): string => LOOK[action][one ? 'single' : 'label']
  const codes = marked.map((n) => n.ticketNumber)
  const rest = codes.length - SHOWN

  async function confirm(action: Action): Promise<void> {
    setBusy(true)
    try {
      const res = await api<{ count: number; undoId: string }>('/service-notes/close', {
        method: 'POST',
        body: JSON.stringify({ noteIds: marked.map((n) => n.id), action, toProducts })
      })
      const count = res.count === 1 ? '1 nota' : `${res.count} notas`
      setAsking(null)
      onDone()
      toast({
        title: `${LOOK[action][res.count === 1 ? 'single' : 'label']}: ${count}`,
        description: res.count < marked.length ? 'Las demás ya no estaban pendientes.' : undefined,
        action: undoMark(
          res.undoId,
          `${count}: ${res.count === 1 ? 'volvió' : 'volvieron'} a como ${res.count === 1 ? 'estaba' : 'estaban'}`
        )
      })
    } catch (err) {
      toast({
        title: 'No se guardó',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive'
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label="Notas marcadas"
      className="flex shrink-0 flex-wrap items-center gap-3 rounded-xl border-2 border-primary bg-card px-4 py-2.5"
    >
      <p className="mr-1 text-lg font-bold" role="status">
        {one ? '1 marcada' : `${marked.length} marcadas`}
      </p>
      {(Object.keys(LOOK) as Action[]).map((action) => {
        const Icon = LOOK[action].icon
        return (
          <Button
            key={action}
            variant={action === 'trash' ? 'destructive' : 'outline'}
            onClick={() => setAsking(action)}
          >
            <Icon aria-hidden /> {nameOf(action)}
          </Button>
        )
      })}
      <Button variant="ghost" className="ml-auto" onClick={onDone}>
        Quitar las marcas
      </Button>

      {asking && (
        <Dialog open onOpenChange={(o) => !o && !busy && setAsking(null)}>
          <DialogContent className="sm:max-w-xl">
            <DialogHeader>
              <DialogTitle className="text-2xl">{LOOK[asking].ask(many, one)}</DialogTitle>
              <DialogDescription className="text-base">{LOOK[asking].explain}</DialogDescription>
            </DialogHeader>
            {!one && (
              <p className="font-mono text-base font-bold">
                {rest > 0 ? `${codes.slice(0, SHOWN).join(', ')} y ${rest} más` : joinEs(codes)}
              </p>
            )}
            {asking === 'kept' && (
              <label className="flex cursor-pointer items-center gap-3 text-base">
                <Checkbox
                  className="size-6"
                  checked={toProducts}
                  onCheckedChange={(v) => setToProducts(v === true)}
                />
                Pasar {one ? 'lo que dejó' : 'todo'} a Mis productos, en “A partes”
              </label>
            )}
            <DialogFooter className="gap-3">
              <Button variant="outline" size="lg" disabled={busy} onClick={() => setAsking(null)}>
                Cancelar
              </Button>
              <Button
                size="lg"
                autoFocus
                variant={asking === 'trash' ? 'destructive' : 'default'}
                disabled={busy}
                onClick={() => void confirm(asking)}
              >
                {busy
                  ? 'Guardando…'
                  : asking === 'trash'
                    ? 'Mandar a la Papelera'
                    : `Sí, ${nameOf(asking).toLowerCase()}`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}
