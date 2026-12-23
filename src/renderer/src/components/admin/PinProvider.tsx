import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { KeyRound, Loader2, Lock } from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { ApiError, api, setAdminPrompt } from '@/lib/api'
import { useSystem } from '@/lib/system'
import { toast } from '@/hooks/use-toast'
import { PinPad } from './PinPad'
import { AdminContext, formatClock, useAdmin } from './admin-context'

type Step = 'pin' | 'recover-code' | 'recover-new' | 'recover-confirm'

/**
 * PIN del encargado para tareas de sistema. Cuando el servidor responde
 * ADMIN_REQUIRED, se abre el teclado y la petición se repite al acertar.
 */
export function PinProvider({ children }: Readonly<{ children: ReactNode }>): ReactElement {
  const { connection } = useSystem()
  const [deadline, setDeadline] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('pin')
  const [pin, setPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [lockedUntil, setLockedUntil] = useState(0)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const ready = connection?.status === 'ready'

  // El permiso lo lleva el servidor; aquí solo se muestra la cuenta regresiva
  const refresh = useCallback((): void => {
    api<{ remainingMs: number; lockedForMs: number }>('/admin/status', { quiet: true })
      .then((s) => {
        setDeadline(s.remainingMs ? Date.now() + s.remainingMs : 0)
        setLockedUntil(s.lockedForMs ? Date.now() + s.lockedForMs : 0)
        setNow(Date.now())
      })
      .catch(() => undefined)
  }, [])
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(refresh, 0)
    return () => clearTimeout(t)
  }, [ready, refresh])

  useEffect(() => {
    if (deadline <= now && lockedUntil <= now) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [deadline, lockedUntil, now])

  const finish = useCallback((ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setOpen(false)
    setPin('')
    setNewPin('')
    setCode('')
    setError(null)
    setStep('pin')
  }, [])

  const requestAdmin = useCallback(() => {
    resolver.current?.(false)
    setOpen(true)
    setStep('pin')
    setError(null)
    setNow(Date.now())
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  useEffect(() => {
    setAdminPrompt(requestAdmin)
    return () => setAdminPrompt(null)
  }, [requestAdmin])

  function handleError(err: unknown): void {
    if (err instanceof ApiError && err.code === 'PIN_LOCKED') {
      const data = err.data as { retryInMs?: number }
      setLockedUntil(Date.now() + (data.retryInMs ?? 5 * 60_000))
      setNow(Date.now())
    }
    setError(err instanceof Error ? err.message : 'No se pudo revisar el PIN.')
  }

  async function submitPin(value: string): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ remainingMs: number }>('/admin/unlock', {
        method: 'POST',
        body: JSON.stringify({ pin: value })
      })
      setDeadline(Date.now() + r.remainingMs)
      setNow(Date.now())
      finish(true)
    } catch (err) {
      handleError(err)
      setPin('')
    } finally {
      setBusy(false)
    }
  }

  async function submitRecovery(confirmPin: string): Promise<void> {
    if (confirmPin !== newPin) {
      setError('Los dos PIN no son iguales. Escríbelo otra vez.')
      setNewPin('')
      setPin('')
      setStep('recover-new')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ remainingMs: number }>('/admin/recover', {
        method: 'POST',
        body: JSON.stringify({ recoveryCode: code, pin: confirmPin })
      })
      setDeadline(Date.now() + r.remainingMs)
      setNow(Date.now())
      toast({ title: 'PIN nuevo guardado', description: 'Úsalo desde ahora en las dos PCs.' })
      finish(true)
    } catch (err) {
      handleError(err)
      setPin('')
      setNewPin('')
      setStep('recover-code')
    } finally {
      setBusy(false)
    }
  }

  const lock = useCallback(async () => {
    await api('/admin/lock', { method: 'POST' }).catch(() => undefined)
    setDeadline(0)
  }, [])

  // Cada acción del encargado ya alarga el permiso en el servidor; esto lo alarga
  // también al escribir o dar clic (una vez por minuto) y actualiza la cuenta regresiva
  const lastKeepAlive = useRef(0)
  const deadlineRef = useRef(deadline)
  useEffect(() => {
    deadlineRef.current = deadline
  }, [deadline])
  const keepAlive = useCallback(() => {
    const t = Date.now()
    if (deadlineRef.current <= t || t - lastKeepAlive.current < 60_000) return
    lastKeepAlive.current = t
    api<{ remainingMs: number }>('/admin/check', { method: 'POST', noPinPrompt: true })
      .then((r) => setDeadline(Date.now() + r.remainingMs))
      .catch(() => setDeadline(0))
  }, [])

  const remainingMs = Math.max(0, deadline - now)
  const lockedMs = Math.max(0, lockedUntil - now)
  const locked = lockedMs > 0

  return (
    <AdminContext.Provider value={{ remainingMs, requestAdmin, lock, keepAlive, refresh }}>
      {children}
      <Dialog open={open} onOpenChange={(o) => !o && finish(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-2xl">
              <KeyRound className="size-6 text-primary" aria-hidden />
              {step === 'pin' ? 'PIN del encargado' : 'Poner un PIN nuevo'}
            </DialogTitle>
            <DialogDescription className="text-base">
              {step === 'pin' &&
                'Esta acción es solo para el encargado. Escribe el PIN de 4 números.'}
              {step === 'recover-code' &&
                'Escribe el código de la etiqueta de recuperación (4 grupos de 5 letras y números).'}
              {step === 'recover-new' && 'Escribe el PIN nuevo de 4 números.'}
              {step === 'recover-confirm' && 'Escribe el PIN nuevo otra vez para confirmar.'}
            </DialogDescription>
          </DialogHeader>

          {error && <InfoBar tone="error">{error}</InfoBar>}
          {locked && (
            <InfoBar tone="warning" live={false}>
              Bloqueado por demasiados intentos. Espera{' '}
              <span className="font-semibold tabular-nums">{formatClock(lockedMs)}</span>.
            </InfoBar>
          )}

          {step === 'recover-code' ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                if (code.replace(/[\s-]/g, '').length !== 20) {
                  setError('El código tiene 20 letras y números (4 grupos de 5).')
                  return
                }
                setError(null)
                setStep('recover-new')
              }}
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="recovery-code">Código de recuperación</Label>
                <Input
                  id="recovery-code"
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                  className="h-14 text-center font-mono text-xl tracking-wider"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" size="lg" onClick={() => setStep('pin')}>
                  Volver al PIN
                </Button>
                <Button type="submit" size="lg" disabled={locked}>
                  Siguiente
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <div className="flex flex-col items-center gap-4 py-2">
              <PinPad
                label={step === 'pin' ? 'PIN' : 'PIN nuevo'}
                value={step === 'recover-new' ? newPin : pin}
                onChange={step === 'recover-new' ? setNewPin : setPin}
                disabled={busy || locked}
                onComplete={(v) => {
                  if (step === 'pin') void submitPin(v)
                  else if (step === 'recover-new') {
                    setError(null)
                    setStep('recover-confirm')
                  } else void submitRecovery(v)
                }}
              />
              {busy && (
                <Loader2 className="size-6 animate-spin text-primary" aria-label="Revisando" />
              )}
              {step === 'pin' && (
                <Button
                  type="button"
                  variant="link"
                  onClick={() => {
                    setError(null)
                    setPin('')
                    setStep('recover-code')
                  }}
                >
                  ¿Olvidaste el PIN?
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminContext.Provider>
  )
}

/** "Encargado 4:32 · Bloquear" en el encabezado mientras dura el permiso. */
export function AdminIndicator(): ReactElement | null {
  const { remainingMs, lock } = useAdmin()
  if (remainingMs <= 0) return null
  return (
    <div
      title={`Abierto con el PIN del encargado: se cierra en ${formatClock(remainingMs)} sin usarlo`}
      className="flex h-9 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 py-1 pr-1 pl-2.5 text-sm font-semibold text-amber-800"
    >
      <KeyRound className="size-4" aria-hidden />
      <span>
        <span className="hidden @min-[60rem]/header:inline">Encargado </span>
        <span className="tabular-nums">{formatClock(remainingMs)}</span>
      </span>
      <Button
        size="xs"
        variant="outline"
        onClick={() => void lock()}
        title="Bloquear: cerrar lo del encargado"
      >
        <Lock aria-hidden />
        <span className="hidden @min-[60rem]/header:inline">Bloquear</span>
        <span className="sr-only @min-[60rem]/header:hidden">Bloquear</span>
      </Button>
    </div>
  )
}
