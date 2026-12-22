import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArchiveRestore,
  Check,
  FileDown,
  Loader2,
  Monitor,
  Printer,
  RefreshCw,
  Server,
  Wifi,
  Wrench
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PinPad } from '@/components/admin/PinPad'
import { api } from '@/lib/api'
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
  const [path, setPath] = useState<'choose' | 'principal' | 'secundaria'>(
    resume ? 'principal' : 'choose'
  )

  return (
    <div className="flex h-screen flex-col overflow-auto bg-background">
      <header className="flex h-16 shrink-0 items-center gap-2.5 border-b border-border bg-card px-8">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Wrench className="size-5" aria-hidden />
        </span>
        <span className="text-lg font-extrabold tracking-tight text-primary">
          ELECTRÓNICA CHENTEL
        </span>
        <span className="ml-3 text-lg font-semibold text-muted-foreground">
          Configuración inicial
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-8 py-10">
        {path === 'choose' && <Choose onPick={setPath} />}
        {path === 'principal' && (
          <PrincipalWizard resume={resume} onBack={() => setPath('choose')} onDone={onDone} />
        )}
        {path === 'secundaria' && <SecondaryWizard onBack={() => setPath('choose')} />}
      </main>
    </div>
  )
}

/* ------------------------------------------------------------------ */

function Choose({
  onPick
}: Readonly<{ onPick: (p: 'principal' | 'secundaria') => void }>): ReactElement {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">¿Qué hace esta computadora?</h1>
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
        description="Disponible pronto."
        disabled
      />
    </div>
  )
}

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
      className="flex w-full cursor-pointer items-start gap-5 rounded-2xl border-2 border-border bg-card px-6 py-5 text-left transition-colors outline-none hover:border-primary hover:bg-primary-soft focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-card"
    >
      <Icon className="mt-1 size-9 shrink-0 text-primary" aria-hidden />
      <span>
        <span className="block text-xl font-bold">{title}</span>
        <span className="mt-1 block text-base text-muted-foreground">{description}</span>
      </span>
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
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            <ArrowLeft aria-hidden /> Atrás
          </Button>
        )}
        <span className="ml-auto text-base font-semibold text-muted-foreground">
          Paso {step} de {total}
        </span>
      </div>
      <div>
        <h1 className="text-3xl font-bold">{title}</h1>
        {description && <p className="mt-2 text-lg text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  )
}

function ErrorBox({ message }: Readonly<{ message: string | null }>): ReactElement | null {
  if (!message) return null
  return (
    <p
      role="alert"
      className="rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-destructive"
    >
      {message}
    </p>
  )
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
    ? (['taller', 'pin', 'folio', 'codigo'] as const)
    : (['taller', 'pc', 'pin', 'folio', 'codigo'] as const)
  type StepName = 'taller' | 'pc' | 'pin' | 'folio' | 'codigo'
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
  const [printNote, setPrintNote] = useState<string | null>(null)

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
  const lastGroup = code?.split('-').pop() ?? ''
  const confirmOk =
    lastFive.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1') ===
    lastGroup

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
        body: JSON.stringify({ businessName, pin, firstFolio: folioNumber, recoveryCode: code })
      })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo terminar la configuración.')
    } finally {
      setBusy(false)
    }
  }

  async function print(): Promise<void> {
    if (!code) return
    setPrintNote(null)
    const r = await window.chentel.printRecovery(code, businessName)
    if (r.ok) setPrintNote('Se mandó a imprimir. Revisa que la etiqueta se lea bien.')
    else if (r.error) setPrintNote(`No se pudo imprimir: ${r.error}`)
  }

  async function savePdf(): Promise<void> {
    if (!code) return
    const r = await window.chentel.saveRecoveryPdf(code, businessName)
    if (r.ok) setPrintNote(`Guardado en ${r.path}. Imprímelo y bórralo de la computadora.`)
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
        description="4 números. Se pide solo para tareas de sistema: enlazar PCs, WhatsApp, vaciar la Papelera y respaldos."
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

  // Paso final: código de recuperación
  return (
    <StepFrame
      step={n}
      total={total}
      title="Etiqueta de recuperación"
      description="Sirve si alguien olvida el PIN y, más adelante, para recuperar los respaldos. Imprímela y guárdala fuera del mostrador. Este código no se vuelve a mostrar."
      onBack={back}
    >
      <div className="rounded-2xl border-2 border-dashed border-input bg-card px-6 py-6 text-center">
        {code ? (
          <p
            className="font-mono text-4xl leading-snug font-bold tracking-widest"
            aria-label="Código de recuperación"
          >
            {code.split('-').slice(0, 2).join('-')}
            <br />
            {code.split('-').slice(2).join('-')}
          </p>
        ) : (
          <Loader2 className="mx-auto size-8 animate-spin text-primary" aria-hidden />
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={() => void print()} disabled={!code}>
          <Printer aria-hidden /> Imprimir etiqueta
        </Button>
        <Button size="lg" variant="outline" onClick={() => void savePdf()} disabled={!code}>
          <FileDown aria-hidden /> Guardar como PDF
        </Button>
      </div>
      {printNote && <p className="text-base text-muted-foreground">{printNote}</p>}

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
                className="flex w-full cursor-pointer items-center gap-4 rounded-2xl border-2 border-border bg-card px-6 py-4 text-left transition-colors hover:border-primary hover:bg-primary-soft"
              >
                <Wifi className="size-7 text-primary" aria-hidden />
                <span>
                  <span className="block text-xl font-bold">{p.name}</span>
                  <span className="block text-base text-muted-foreground">{p.host}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {found && found.length === 0 && (
          <p className="rounded-xl bg-secondary px-4 py-3 text-base">
            No se encontró ninguna PC principal. Revisa que esté prendida y con el programa abierto,
            o escribe su dirección abajo (aparece en la PC principal, en Configuración → PCs
            enlazadas).
          </p>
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
