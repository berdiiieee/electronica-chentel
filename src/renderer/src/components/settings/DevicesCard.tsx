import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { Link2, Link2Off, Monitor, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { api, isCancelledPin } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useLiveRefresh, useSystem } from '@/lib/system'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from '@/hooks/use-toast'
import { useAdmin, formatClock } from '@/components/admin/admin-context'
import { SettingsCard } from './SettingsCard'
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
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [confirmDialog, confirm] = useConfirm()
  const countWhenOpened = useRef(0)

  const load = useCallback(() => {
    api<{ devices: LinkedDevice[] }>('/devices')
      .then((r) => setDevices(r.devices))
      .catch(() => setDevices([]))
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
    <SettingsCard
      title="PCs enlazadas"
      description="Otras computadoras del local que usan la misma información que esta."
    >
      {confirmDialog}
      <div className="mb-4 flex items-start gap-3 rounded-xl bg-secondary px-4 py-3">
        <Server className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <p className="text-base">
          Esta es la <strong>PC principal</strong> ({info?.deviceName ?? '—'}).
          {info?.addresses.length ? (
            <>
              {' '}
              Su dirección en la red:{' '}
              <strong className="font-mono">{info.addresses.join(' · ')}</strong>
            </>
          ) : (
            ' No está conectada a ninguna red.'
          )}
        </p>
      </div>
      <PublicNetworkWarning />
      {lanError && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-destructive"
        >
          La conexión de red no está lista: {lanError}
        </p>
      )}

      {devices === null ? (
        <p className="text-base text-muted-foreground">Cargando…</p>
      ) : devices.length === 0 ? (
        <p className="mb-4 rounded-xl border border-dashed border-border px-4 py-5 text-base text-muted-foreground">
          Todavía no hay otra PC enlazada.
        </p>
      ) : (
        <ul className="mb-4 divide-y divide-border rounded-xl border border-border">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-4 px-4 py-3">
              <Monitor className="size-6 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold">{d.name}</p>
                <p className="text-sm text-muted-foreground">
                  Último uso:{' '}
                  {d.lastSeenAt ? formatDateTime(d.lastSeenAt) : 'todavía no se conecta'}
                </p>
              </div>
              <Button variant="destructive" size="sm" onClick={() => void unlink(d)}>
                <Link2Off aria-hidden /> Desenlazar
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Button onClick={() => void startPairing()} disabled={!!lanError}>
        <Link2 aria-hidden /> Enlazar otra PC
      </Button>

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
          <Button variant="outline" onClick={closePairing}>
            Cerrar
          </Button>
        </DialogContent>
      </Dialog>
    </SettingsCard>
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
    <SettingsCard
      title="PCs enlazadas"
      description="Esta computadora usa la información de la PC principal."
    >
      {confirmDialog}
      <div className="mb-4 flex items-start gap-3 rounded-xl bg-secondary px-4 py-3">
        <Monitor className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <p className="text-base">
          Esta PC (<strong>{info?.deviceName ?? '—'}</strong>) está conectada a la PC principal{' '}
          <strong>{info?.principal?.name ?? '—'}</strong>
          {info?.principal?.host ? (
            <>
              {' '}
              en <span className="font-mono">{info.principal.host}</span>
            </>
          ) : null}
          .
        </p>
      </div>
      <Button variant="destructive" disabled={busy} onClick={() => void unlinkSelf()}>
        <Link2Off aria-hidden /> Desenlazar esta PC
      </Button>
    </SettingsCard>
  )
}
