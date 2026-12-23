import { useState, type ReactElement } from 'react'
import { KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { api, isCancelledPin } from '@/lib/api'
import { toast } from '@/hooks/use-toast'
import { PinPad } from '@/components/admin/PinPad'
import { useAdmin } from '@/components/admin/admin-context'
import { SettingsCard } from './SettingsCard'

/** PIN del encargado: cambiarlo y bloquear el permiso a mano. */
export function SecurityCard(): ReactElement {
  const { remainingMs, lock } = useAdmin()
  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<'first' | 'confirm'>('first')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [error, setError] = useState<string | null>(null)

  function reset(): void {
    setStage('first')
    setFirst('')
    setSecond('')
    setError(null)
  }

  async function begin(): Promise<void> {
    try {
      // Pide el PIN actual antes de dejar poner uno nuevo
      await api('/admin/check', { method: 'POST' })
      reset()
      setOpen(true)
    } catch (err) {
      if (!isCancelledPin(err)) {
        toast({
          title: 'No se pudo',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      }
    }
  }

  async function save(pin: string): Promise<void> {
    try {
      await api('/admin/change-pin', { method: 'POST', body: JSON.stringify({ pin }) })
      setOpen(false)
      toast({ title: 'PIN cambiado', description: 'Úsalo desde ahora en las dos PCs.' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el PIN.')
      setFirst('')
      setSecond('')
      setStage('first')
    }
  }

  return (
    <SettingsCard
      title="PIN del encargado"
      description="Se pide para las opciones del encargado, Estadísticas, enlazar PCs, WhatsApp, vaciar la Papelera y respaldos. El permiso se acaba a los 5 minutos sin usarlo."
    >
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => void begin()}>
          <KeyRound aria-hidden /> Cambiar PIN
        </Button>
        {remainingMs > 0 && (
          <Button variant="outline" onClick={() => void lock()}>
            Bloquear ahora
          </Button>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {stage === 'first' ? 'PIN nuevo' : 'Escribe el PIN nuevo otra vez'}
            </DialogTitle>
            <DialogDescription className="text-base">4 números.</DialogDescription>
          </DialogHeader>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-4 py-3 text-base font-semibold text-destructive"
            >
              {error}
            </p>
          )}
          <div className="flex justify-center py-2">
            <PinPad
              label={stage === 'first' ? 'PIN nuevo' : 'Confirmar PIN'}
              value={stage === 'first' ? first : second}
              onChange={stage === 'first' ? setFirst : setSecond}
              onComplete={(v) => {
                if (stage === 'first') {
                  setError(null)
                  setStage('confirm')
                } else if (v === first) void save(v)
                else {
                  reset()
                  setError('Los dos PIN no son iguales. Escríbelo otra vez.')
                }
              }}
            />
          </div>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  )
}
