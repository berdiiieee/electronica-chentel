import { useState, type ReactElement } from 'react'
import { KeyRound, Lock, ShieldCheck } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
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
import { formatClock, useAdmin } from '@/components/admin/admin-context'
import { SettingsGroup, SettingsRow } from './rows'

/** PIN del encargado: cambiarlo y bloquear el permiso a mano. */
export function SecurityCard(): ReactElement {
  const { remainingMs, lock } = useAdmin()
  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<'first' | 'confirm'>('first')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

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
    setSaving(true)
    try {
      await api('/admin/change-pin', { method: 'POST', body: JSON.stringify({ pin }) })
      setOpen(false)
      toast({ title: 'PIN cambiado', description: 'Úsalo desde ahora en las dos PCs.' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el PIN.')
      setFirst('')
      setSecond('')
      setStage('first')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsGroup>
      <SettingsRow
        id="opt-pin"
        icon={KeyRound}
        title="PIN del encargado"
        description="4 números. Sirve en las dos PCs."
      >
        <Button variant="outline" onClick={() => void begin()}>
          Cambiar PIN
        </Button>
      </SettingsRow>
      {remainingMs > 0 && (
        <SettingsRow
          icon={Lock}
          title="Está abierto con el PIN"
          description={`Se cierra solo en ${formatClock(remainingMs)} sin usarlo`}
        >
          <Button variant="outline" onClick={() => void lock()}>
            Bloquear ahora
          </Button>
        </SettingsRow>
      )}
      <SettingsRow
        icon={ShieldCheck}
        title="Qué pide el PIN"
        description="Las opciones del encargado, Estadísticas, enlazar PCs, WhatsApp, vaciar la Papelera y respaldos."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {stage === 'first' ? 'PIN nuevo' : 'Escribe el PIN nuevo otra vez'}
            </DialogTitle>
            <DialogDescription className="text-base">
              {saving ? 'Guardando el PIN…' : '4 números.'}
            </DialogDescription>
          </DialogHeader>
          {error && <InfoBar tone="error">{error}</InfoBar>}
          <div className="flex justify-center py-2">
            <PinPad
              label={stage === 'first' ? 'PIN nuevo' : 'Confirmar PIN'}
              value={stage === 'first' ? first : second}
              onChange={stage === 'first' ? setFirst : setSecond}
              disabled={saving}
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
    </SettingsGroup>
  )
}
