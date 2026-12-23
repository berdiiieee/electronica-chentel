import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { Link2, Link2Off, Monitor, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { api, isCancelledPin } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useLiveRefresh, useSystem } from '@/lib/system'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from '@/hooks/use-toast'
import { useAdmin, formatClock } from '@/components/admin/admin-context'
import { InfoBar } from '@/components/common/InfoBar'
import { SettingsGroup, SettingsLoading, SettingsRow } from './rows'
import { PublicNetworkWarning } from './PublicNetworkWarning'

interface LinkedDevice {
  id: string
  name: string
  createdAt: string
  lastSeenAt: string | null
}

/** PCs enlazadas: en la principal, enlazar y desenlazar; en la secundaria, a quién está conectada. */
export function DevicesCard(): ReactElement | null {
  const { info } = useSystem()
  if (info?.mode === 'secundaria') return <SecondaryDevicesCard />
  if (info?.mode === 'principal') return <PrincipalDevicesCard />
  return null
}

function PrincipalDevicesCard(): ReactElement {
  const { info } = useSystem()
  const [devices, setDevices] = useState<LinkedDevice[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [confirmDialog, confirm] = useConfirm()
  const countWhenOpened = useRef(0)

  const load = useCallback(() => {
    api<{ devices: LinkedDevice[] }>('/devices')
      .then((r) => {
        setDevices(r.devices)
        setLoadError('')
      })
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la lista de PCs')
      )
  }, [])
  useEffect(load, [load])
  useLiveRefresh(['Device'], load)

  // Si aparece una PC nueva mientras se muestra el código, el enlace funcionó
  useEffect(() => {
    if (!pairing || !devices) return
    if (devices.length > countWhenOpened.current) {
      const newest = [...devices].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
      toast({ title: `Se enlazó la PC "${newest.name}"` })
      setPairing(null)
    }
  }, [devices, pairing])

  useEffect(() => {
    if (!pairing) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [pairing])

  async function startPairing(): Promise<void> {
    try {
      const r = await api<{ code: string; expiresInMs: number }>('/devices/pairing-code', {
        method: 'POST'
      })
      countWhenOpened.current = devices?.length ?? 0
      setNow(Date.now())
      setPairing({ code: r.code, expiresAt: Date.now() + r.expiresInMs })
    } catch (err) {
      if (!isCancelledPin(err)) {
        toast({
          title: 'No se pudo crear el código',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      }
    }
  }

  function closePairing(): void {
    setPairing(null)
    void api('/devices/pairing-code', { method: 'DELETE' }).catch(() => undefined)
  }

  async function unlink(device: LinkedDevice): Promise<void> {
    const ok = await confirm({
      title: `¿Desenlazar la PC "${device.name}"?`,
      description:
        'Esa computadora dejará de ver la información. Para volver a usarla habrá que enlazarla de nuevo con un código.',
      confirmLabel: 'Sí, desenlazar',
      destructive: true
    })
    if (!ok) return
    try {
      await api(`/devices/${device.id}`, { method: 'DELETE' })
      toast({ title: `"${device.name}" quedó desenlazada` })
      load()
    } catch (err) {
      if (!isCancelledPin(err)) {
        toast({
          title: 'No se pudo desenlazar',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive'
        })
      }
    }
  }

  const remaining = pairing ? Math.max(0, pairing.expiresAt - now) : 0
  const lanError = info?.lan && !info.lan.ready ? info.lan.error : null

  return (
    <SettingsGroup description="Otras computadoras del local que usan la misma información que esta.">
      {confirmDialog}
      <PublicNetworkWarning />
      {lanError && (
        <InfoBar tone="error" title="La conexión de red no está lista:">
          {lanError}
        </InfoBar>
      )}
      <SettingsRow
        icon={Server}
        title={`${info?.deviceName ?? 'Esta PC'} · PC principal`}
        description={
          info?.addresses.length ? (
            <>
              Es esta. Su dirección en la red:{' '}
              <span className="font-mono">{info.addresses.join(' · ')}</span>
            </>
          ) : (
            'Es esta. No está conectada a ninguna red.'
          )
        }
      />
      {devices === null && (
        <SettingsLoading
          error={loadError}
          onRetry={() => {
            setLoadError('')
            load()
          }}
        />
      )}
      {devices?.map((d) => (
        <SettingsRow
          key={d.id}
          icon={Monitor}
          title={d.name}
          description={`Último uso: ${d.lastSeenAt ? formatDateTime(d.lastSeenAt) : 'todavía no se conecta'}`}
        >
          <Button variant="destructive" onClick={() => void unlink(d)}>
            <Link2Off aria-hidden /> Desenlazar
          </Button>
        </SettingsRow>
      ))}
      <SettingsRow
        id="opt-enlazar"
        icon={Link2}
        title={devices?.length === 0 ? 'Todavía no hay otra PC enlazada' : 'Agregar otra PC'}
        description="Se enlaza con un código de 6 números que se escribe en la otra PC"
      >
        <Button onClick={() => void startPairing()} disabled={!!lanError}>
          <Link2 aria-hidden /> Enlazar otra PC
        </Button>
      </SettingsRow>

      <Dialog open={!!pairing} onOpenChange={(o) => !o && closePairing()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-2xl">Código para enlazar</DialogTitle>
            <DialogDescription className="text-base">
              En la otra computadora abre el programa, elige{' '}
              <strong>“Esta PC se conecta a la principal”</strong> y escribe este código.
            </DialogDescription>
          </DialogHeader>
          {remaining > 0 ? (
            <div className="flex flex-col items-center gap-3 py-4">
              <p
                className="font-mono text-6xl font-bold tracking-[0.2em]"
                aria-label={`Código ${pairing?.code.split('').join(' ')}`}
              >
                {pairing?.code.slice(0, 3)} {pairing?.code.slice(3)}
              </p>
              <p className="text-base text-muted-foreground">
                Vence en{' '}
                <span className="font-semibold tabular-nums">{formatClock(remaining)}</span>. Sirve
                una sola vez.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-4">
              <p className="text-lg font-semibold">El código ya venció.</p>
              <Button onClick={() => void startPairing()}>Pedir otro código</Button>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closePairing}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsGroup>
  )
}

function SecondaryDevicesCard(): ReactElement {
  const { info } = useSystem()
  const { requestAdmin } = useAdmin()
  const [confirmDialog, confirm] = useConfirm()
  const [busy, setBusy] = useState(false)

  async function unlinkSelf(): Promise<void> {
    const ok = await confirm({
      title: '¿Desenlazar esta PC?',
      description: `Esta computadora dejará de usar la información de ${info?.principal?.name ?? 'la PC principal'}. Después podrás enlazarla de nuevo con un código.`,
      confirmLabel: 'Sí, desenlazar esta PC',
      destructive: true
    })
    if (!ok) return
    setBusy(true)
    try {
      let r = await window.chentel.unlinkSelf()
      if (!r.ok && r.code === 'ADMIN_REQUIRED' && (await requestAdmin()))
        r = await window.chentel.unlinkSelf()
      if (!r.ok && r.error && r.code !== 'ADMIN_REQUIRED') {
        toast({ title: 'No se pudo desenlazar', description: r.error, variant: 'destructive' })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsGroup description="Esta computadora usa la información de la PC principal.">
      {confirmDialog}
      <SettingsRow
        icon={Server}
        title={`${info?.principal?.name ?? '—'} · PC principal`}
        description={
          info?.principal?.host ? (
            <>
              En <span className="font-mono">{info.principal.host}</span>
            </>
          ) : undefined
        }
      />
      <SettingsRow
        icon={Monitor}
        title={`${info?.deviceName ?? '—'} · esta PC`}
        description="Está enlazada a la principal"
      >
        <Button variant="destructive" disabled={busy} onClick={() => void unlinkSelf()}>
          <Link2Off aria-hidden /> {busy ? 'Desenlazando…' : 'Desenlazar esta PC'}
        </Button>
      </SettingsRow>
    </SettingsGroup>
  )
}
