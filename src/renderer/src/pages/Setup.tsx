import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArchiveRestore,
  Check,
  ChevronRight,
  FolderOpen,
  Loader2,
  Monitor,
  RefreshCw,
  Server,
  Wifi,
  Wrench
} from 'lucide-react'
import { InfoBar } from '@/components/common/InfoBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PinPad } from '@/components/admin/PinPad'
import { api } from '@/lib/api'
import { PasswordInput } from '@/components/backup/PasswordInput'
import { RecoveryLabel } from '@/components/backup/RecoveryLabel'
import { matchesLastGroup } from '@/lib/recovery'
import { RestoreFlow } from '@/components/backup/RestoreFlow'
import { cn } from '@/lib/utils'

type FoundPrincipal = Awaited<ReturnType<typeof window.chentel.discover>>[number]

/**
 * Asistente de la primera vez. Decide si esta computadora es la PC principal
 * (guarda la información y manda los WhatsApp) o se conecta a ella.
 * `resume`: la PC ya quedó como principal pero falta terminar la configuración.
 */
export default function Setup({
  resume = false,
  onDone
}: Readonly<{ resume?: boolean; onDone: () => void }>): ReactElement {
  const [path, setPath] = useState<'choose' | 'principal' | 'secundaria' | 'restaurar'>(
    resume ? 'principal' : 'choose'
  )

  return (
    <div className="flex h-screen flex-col overflow-auto bg-background">
      <header className="flex h-16 shrink-0 items-center gap-2.5 px-6">
        <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground">
          <Wrench className="size-4" aria-hidden />
        </span>
        <span className="text-base font-extrabold tracking-tight text-brand">
          ELECTRÓNICA CHENTEL
        </span>
        <span className="ml-3 text-base text-muted-foreground">Configuración inicial</span>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-8 pt-8 pb-12">
        {path === 'choose' && <Choose onPick={setPath} />}
        {path === 'principal' && (
          <PrincipalWizard resume={resume} onBack={() => setPath('choose')} onDone={onDone} />
        )}
        {path === 'secundaria' && <SecondaryWizard onBack={() => setPath('choose')} />}
        {path === 'restaurar' && <RestoreWizard onBack={() => setPath('choose')} onDone={onDone} />}
      </main>
    </div>
  )
}

/* ------------------------------------------------------------------ */

function Choose({
  onPick
}: Readonly<{ onPick: (p: 'principal' | 'secundaria' | 'restaurar') => void }>): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <div className="mb-5">
        <h1 className="font-display text-3xl font-semibold">¿Qué hace esta computadora?</h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Solo se pregunta una vez. Si hay dos computadoras, configura primero la principal.
        </p>
      </div>
      <BigChoice
        icon={Server}
        title="Esta es la PC principal"
        description="Guarda toda la información y manda los WhatsApp. Debe ser la que pasa más tiempo prendida (por ejemplo, la del taller)."
        onClick={() => onPick('principal')}
      />
      <BigChoice
        icon={Monitor}
        title="Esta PC se conecta a la principal"
        description="Usa la misma información que la PC principal por la red del local (por ejemplo, la del mostrador)."
        onClick={() => onPick('secundaria')}
      />
      <BigChoice
        icon={ArchiveRestore}
        title="Recuperar desde un respaldo"
        description="Esta PC nueva o reinstalada se vuelve la principal con la información de un respaldo. Necesitas el archivo del respaldo y la contraseña o la etiqueta de recuperación."
        onClick={() => onPick('restaurar')}
      />
    </div>
  )
}

/** Renglón grande que se toca completo, como las opciones de Configuración */
const CHOICE_CLASS =
  'flex w-full cursor-pointer items-center gap-5 rounded-lg border border-border bg-card px-5 text-left transition-colors outline-none hover:bg-[#f9f9f9] focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-card'

function BigChoice({
  icon: Icon,
  title,
  description,
  onClick,
  disabled
}: Readonly<{
  icon: typeof Server
  title: string
  description: string
  onClick?: () => void
  disabled?: boolean
}>): ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(CHOICE_CLASS, 'py-5')}
    >
      <Icon className="size-8 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-xl font-semibold">{title}</span>
        <span className="mt-1 block text-base text-muted-foreground">{description}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  )
}

/* ------------------------------------------------------------------ */

function StepFrame({
  step,
  total,
  title,
  description,
  onBack,
  children
}: Readonly<{
  step: number
  total: number
  title: string
  description?: ReactNode
  onBack?: () => void
  children: ReactNode
}>): ReactElement {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex min-h-10 items-center gap-5">
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            <ArrowLeft aria-hidden /> Atrás
          </Button>
        )}
        {total > 1 && (
          <>
            <span className="flex flex-1 gap-1.5" aria-hidden>
              {Array.from({ length: total }, (_, i) => (
                <span
                  key={i}
                  className={cn('h-1 flex-1 rounded-full', i < step ? 'bg-primary' : 'bg-black/10')}
                />
              ))}
            </span>
            <span className="text-base font-semibold text-muted-foreground">
              Paso {step} de {total}
            </span>
          </>
        )}
      </div>
      <section className="flex flex-col gap-6 rounded-xl border border-border bg-card px-7 py-7">
        <div>
          <h1 className="font-display text-2xl font-semibold">{title}</h1>
          {description && <p className="mt-2 text-lg text-muted-foreground">{description}</p>}
        </div>
        {children}
      </section>
    </div>
  )
}

function ErrorBox({ message }: Readonly<{ message: string | null }>): ReactElement | null {
  if (!message) return null
  return <InfoBar tone="error">{message}</InfoBar>
}

function TextStep({
  id,
  label,
  value,
  onChange,
  onNext,
  maxLength = 40
}: Readonly<{
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  onNext: () => void
  maxLength?: number
}>): ReactElement {
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) onNext()
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          autoFocus
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          className="h-14 text-xl"
        />
      </div>
      <Button type="submit" size="lg" disabled={!value.trim()} className="self-start">
        Siguiente
      </Button>
    </form>
  )
}

const ticket = (n: number): string => `ID-${String(n).padStart(4, '0')}`

function PrincipalWizard({
  resume,
  onBack,
  onDone
}: Readonly<{ resume: boolean; onBack: () => void; onDone: () => void }>): ReactElement {
  const steps = resume
    ? (['taller', 'pin', 'folio', 'respaldo', 'codigo'] as const)
    : (['taller', 'pc', 'pin', 'folio', 'respaldo', 'codigo'] as const)
  type StepName = 'taller' | 'pc' | 'pin' | 'folio' | 'respaldo' | 'codigo'
  const [index, setIndex] = useState(0)
  const step: StepName = steps[index]
  const [businessName, setBusinessName] = useState('Electrónica Chentel')
  const [deviceName, setDeviceName] = useState('Taller')
  const [pin, setPin] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [pinStage, setPinStage] = useState<'first' | 'confirm'>('first')
  const [folio, setFolio] = useState('1')
  const [code, setCode] = useState<string | null>(null)
  const [lastFive, setLastFive] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [backupPassword, setBackupPassword] = useState('')
  const [backupPassword2, setBackupPassword2] = useState('')
  const [backupFolder, setBackupFolder] = useState<string | null>(null)
  const [defaultFolder, setDefaultFolder] = useState('')

  useEffect(() => {
    void window.chentel.getAppInfo().then((info) => setDefaultFolder(info.backupDir))
  }, [])

  const total = steps.length
  const next = (): void => {
    setError(null)
    setIndex((i) => Math.min(i + 1, total - 1))
  }
  const back = (): void => {
    setError(null)
    if (index === 0) onBack()
    else setIndex((i) => i - 1)
  }

  useEffect(() => {
    if (step === 'codigo' && !code) void window.chentel.newRecoveryCode().then(setCode)
  }, [step, code])

  const folioNumber = Number(folio)
  const folioValid = Number.isInteger(folioNumber) && folioNumber >= 1 && folioNumber <= 999_999
  const confirmOk = matchesLastGroup(code, lastFive)
  const passwordShort = backupPassword.length > 0 && backupPassword.length < 8
  const passwordsDiffer = backupPassword2.length > 0 && backupPassword !== backupPassword2
  const passwordOk = backupPassword.length >= 8 && backupPassword === backupPassword2

  async function finish(): Promise<void> {
    if (!code) return
    setBusy(true)
    setError(null)
    try {
      if (!resume) {
        const r = await window.chentel.setupPrincipal(deviceName)
        if (!r.ok) throw new Error(r.error ?? 'No se pudo preparar esta PC.')
      }
      await api('/setup/init', {
        method: 'POST',
        body: JSON.stringify({
          businessName,
          pin,
          firstFolio: folioNumber,
          recoveryCode: code,
          backup: { password: backupPassword, folder: backupFolder ?? undefined }
        })
      })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo terminar la configuración.')
    } finally {
      setBusy(false)
    }
  }

  const n = index + 1

  if (step === 'taller') {
    return (
      <StepFrame
        step={n}
        total={total}
        title="Nombre del taller"
        description="Aparece en los mensajes y en las notas."
        onBack={back}
      >
        <TextStep
          id="setup-business"
          label="Nombre del taller"
          value={businessName}
          onChange={setBusinessName}
          onNext={next}
          maxLength={80}
        />
      </StepFrame>
    )
  }
  if (step === 'pc') {
    return (
      <StepFrame
        step={n}
        total={total}
        title="Nombre de esta PC"
        description="Así se verá en el historial y en la otra computadora."
        onBack={back}
      >
        <TextStep
          id="setup-device"
          label="Nombre de esta PC"
          value={deviceName}
          onChange={setDeviceName}
          onNext={next}
        />
      </StepFrame>
    )
  }
  if (step === 'pin') {
    return (
      <StepFrame
        step={n}
        total={total}
        title={pinStage === 'first' ? 'PIN del encargado' : 'Escribe el PIN otra vez'}
        description="4 números. Se pide para ver Estadísticas y para las opciones del encargado: WhatsApp, respaldos, enlazar PCs y vaciar la Papelera."
        onBack={() => {
          setPin('')
          setPinConfirm('')
          setPinStage('first')
          back()
        }}
      >
        <ErrorBox message={error} />
        <PinPad
          label={pinStage === 'first' ? 'PIN' : 'Confirmar PIN'}
          value={pinStage === 'first' ? pin : pinConfirm}
          onChange={pinStage === 'first' ? setPin : setPinConfirm}
          onComplete={(v) => {
            if (pinStage === 'first') {
              setError(null)
              setPinStage('confirm')
            } else if (v === pin) {
              next()
            } else {
              setError('Los dos PIN no son iguales. Escríbelo otra vez.')
              setPin('')
              setPinConfirm('')
              setPinStage('first')
            }
          }}
        />
      </StepFrame>
    )
  }
  if (step === 'folio') {
    return (
      <StepFrame
        step={n}
        total={total}
        title="Folio de la primera nota"
        description="Si ya llevaban folios en el sistema anterior, escribe el que sigue."
        onBack={() => {
          setPin('')
          setPinConfirm('')
          setPinStage('first')
          back()
        }}
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (folioValid) next()
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="setup-folio">Primer folio</Label>
            <Input
              id="setup-folio"
              autoFocus
              inputMode="numeric"
              value={folio}
              onChange={(e) => setFolio(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="h-14 w-48 text-xl"
            />
          </div>
          <p className="text-lg">
            {folioValid ? (
              <>
                La primera nota será <strong className="font-mono">{ticket(folioNumber)}</strong>.
              </>
            ) : (
              <span className="font-semibold text-destructive">Escribe un número de 1 o más.</span>
            )}
          </p>
          <Button type="submit" size="lg" disabled={!folioValid} className="self-start">
            Siguiente
          </Button>
        </form>
      </StepFrame>
    )
  }

  if (step === 'respaldo') {
    return (
      <StepFrame
        step={n}
        total={total}
        title="Contraseña de respaldos"
        description="La información se respalda sola todos los días, guardada con candado. Para abrir un respaldo se necesita esta contraseña o la etiqueta de recuperación (el siguiente paso)."
        onBack={back}
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (passwordOk) next()
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="setup-backup-pass">Contraseña (8 caracteres o más)</Label>
            <PasswordInput
              id="setup-backup-pass"
              value={backupPassword}
              onChange={setBackupPassword}
              autoFocus
            />
            {passwordShort && (
              <p className="text-base font-semibold text-destructive">
                Le faltan {8 - backupPassword.length} caracteres.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="setup-backup-pass2">Escríbela otra vez</Label>
            <PasswordInput
              id="setup-backup-pass2"
              value={backupPassword2}
              onChange={setBackupPassword2}
            />
            {passwordsDiffer && (
              <p className="text-base font-semibold text-destructive">
                Las dos contraseñas no son iguales.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary px-5 py-4">
            <span className="text-base text-muted-foreground">Los respaldos se guardan en:</span>
            <span className="font-mono text-base break-all">{backupFolder ?? defaultFolder}</span>
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={() =>
                void window.chentel
                  .chooseFolder(backupFolder ?? defaultFolder)
                  .then((f) => f && setBackupFolder(f))
              }
            >
              <FolderOpen aria-hidden /> Elegir otra carpeta
            </Button>
          </div>
          <Button type="submit" size="lg" disabled={!passwordOk} className="self-start">
            Siguiente
          </Button>
        </form>
      </StepFrame>
    )
  }

  // Paso final: código de recuperación
  return (
    <StepFrame
      step={n}
      total={total}
      title="Etiqueta de recuperación"
      description="Sirve si alguien olvida el PIN o la contraseña de respaldos. Imprímela y guárdala fuera del mostrador. Este código no se vuelve a mostrar."
      onBack={back}
    >
      <RecoveryLabel code={code} businessName={businessName} />

      <form
        className="flex flex-col gap-4 border-t border-border pt-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (confirmOk && !busy) void finish()
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="setup-last5">
            Para confirmar, escribe los últimos 5 caracteres de la etiqueta
          </Label>
          <Input
            id="setup-last5"
            value={lastFive}
            maxLength={6}
            onChange={(e) => setLastFive(e.target.value.toUpperCase())}
            className="h-14 w-56 text-center font-mono text-2xl tracking-widest"
            autoComplete="off"
            spellCheck={false}
          />
          {lastFive.length >= 5 && !confirmOk && (
            <p className="text-base font-semibold text-destructive">
              No coincide con el final del código.
            </p>
          )}
        </div>
        <ErrorBox message={error} />
        <Button type="submit" size="lg" disabled={!confirmOk || busy} className="self-start">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
          {busy ? 'Preparando…' : 'Terminar'}
        </Button>
      </form>
    </StepFrame>
  )
}

/* ------------------------------------------------------------------ */

function RestoreWizard({
  onBack,
  onDone
}: Readonly<{ onBack: () => void; onDone: () => void }>): ReactElement {
  return (
    <StepFrame
      step={1}
      total={1}
      title="Recuperar desde un respaldo"
      description="Busca el archivo del respaldo (termina en .chbk). Puede estar en una USB o en la carpeta Respaldos Chentel de la otra PC."
      onBack={onBack}
    >
      <RestoreFlow wizard onCancel={onBack} onDone={onDone} />
    </StepFrame>
  )
}

/* ------------------------------------------------------------------ */

function SecondaryWizard({ onBack }: Readonly<{ onBack: () => void }>): ReactElement {
  const [step, setStep] = useState<'pc' | 'buscar' | 'codigo'>('pc')
  const [deviceName, setDeviceName] = useState('Mostrador')
  const [found, setFound] = useState<FoundPrincipal[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [manual, setManual] = useState('')
  const [target, setTarget] = useState<{
    host: string
    port?: number
    name?: string
    fingerprint?: string
  } | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function search(): Promise<void> {
    setSearching(true)
    setFound(null)
    try {
      setFound(await window.chentel.discover())
    } catch {
      setFound([]) // sin red: se dice que no se encontró y cómo escribir la dirección
    } finally {
      setSearching(false)
    }
  }

  async function pair(): Promise<void> {
    if (!target) return
    setBusy(true)
    setError(null)
    const r = await window.chentel.pair({
      host: target.host,
      port: target.port,
      code,
      deviceName,
      fingerprint: target.fingerprint
    })
    setBusy(false)
    // Si salió bien, la app cambia sola a la pantalla normal
    if (!r.ok) setError(r.error ?? 'No se pudo enlazar.')
  }

  if (step === 'pc') {
    return (
      <StepFrame
        step={1}
        total={3}
        title="Nombre de esta PC"
        description="Así se verá en el historial y en la PC principal."
        onBack={onBack}
      >
        <TextStep
          id="setup-device2"
          label="Nombre de esta PC"
          value={deviceName}
          onChange={setDeviceName}
          onNext={() => {
            setStep('buscar')
            if (found === null) void search()
          }}
        />
      </StepFrame>
    )
  }

  if (step === 'buscar') {
    const manualHost = manual.trim().split(':')[0]
    const manualPort = Number(manual.trim().split(':')[1]) || undefined
    return (
      <StepFrame
        step={2}
        total={3}
        title="Buscar la PC principal"
        description="La PC principal debe estar prendida, con el programa abierto y en la misma red."
        onBack={() => setStep('pc')}
      >
        {searching && (
          <p className="flex items-center gap-3 text-lg font-semibold">
            <Loader2 className="size-6 animate-spin text-primary" aria-hidden /> Buscando en la red…
          </p>
        )}
        {found && found.length > 0 && (
          <div className="flex flex-col gap-3">
            {found.map((p) => (
              <button
                key={p.fingerprint}
                type="button"
                onClick={() => {
                  setTarget(p)
                  setStep('codigo')
                }}
                className={cn(CHOICE_CLASS, 'py-4')}
              >
                <Wifi className="size-7 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-semibold">{p.name}</span>
                  <span className="block text-base text-muted-foreground">{p.host}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            ))}
          </div>
        )}
        {found && found.length === 0 && (
          <InfoBar tone="warning" title="No se encontró ninguna PC principal.">
            Revisa que esté prendida y con el programa abierto, o escribe su dirección abajo
            (aparece en la PC principal, en Configuración → PCs enlazadas).
          </InfoBar>
        )}
        <Button
          variant="outline"
          onClick={() => void search()}
          disabled={searching}
          className="self-start"
        >
          <RefreshCw aria-hidden /> Buscar otra vez
        </Button>

        <form
          className="flex flex-col gap-3 border-t border-border pt-6"
          onSubmit={(e) => {
            e.preventDefault()
            if (!manualHost) return
            setTarget({ host: manualHost, port: manualPort })
            setStep('codigo')
          }}
        >
          <Label htmlFor="setup-host">O escribe la dirección de la PC principal</Label>
          <div className="flex gap-3">
            <Input
              id="setup-host"
              value={manual}
              onChange={(e) => setManual(e.target.value.replace(/[^\w.:-]/g, ''))}
              placeholder="192.168.1.20"
              className="h-14 w-72 text-xl"
            />
            <Button type="submit" size="lg" variant="outline" disabled={!manualHost}>
              Usar esta dirección
            </Button>
          </div>
        </form>
      </StepFrame>
    )
  }

  return (
    <StepFrame
      step={3}
      total={3}
      title="Código de enlace"
      description={
        <>
          En la PC principal{target?.name ? ` (${target.name})` : ''} entra a{' '}
          <strong>Configuración → PCs enlazadas → Enlazar otra PC</strong> y escribe aquí el código
          de 6 números que aparece.
        </>
      }
      onBack={() => {
        setError(null)
        setCode('')
        setStep('buscar')
      }}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 6 && !busy) void pair()
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="setup-code">Código de 6 números</Label>
          <Input
            id="setup-code"
            autoFocus
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className={cn('h-16 w-64 text-center font-mono text-4xl tracking-[0.3em]')}
            autoComplete="off"
          />
        </div>
        <ErrorBox message={error} />
        <Button type="submit" size="lg" disabled={code.length !== 6 || busy} className="self-start">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
          {busy ? 'Enlazando…' : 'Enlazar'}
        </Button>
      </form>
    </StepFrame>
  )
}
