import { useState, type ReactElement, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Copy,
  FolderOpen,
  KeyRound,
  Loader2,
  Save,
  Tag
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { api, isCancelledPin } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useSystem } from '@/lib/system'
import { toast } from '@/hooks/use-toast'
import { PasswordInput } from '@/components/backup/PasswordInput'
import { RecoveryLabel } from '@/components/backup/RecoveryLabel'
import { matchesLastGroup } from '@/lib/recovery'
import { RestoreFlow } from '@/components/backup/RestoreFlow'
import {
  backupProblem,
  useBackupStatus,
  type BackupLogEntry,
  type BackupStatus
} from '@/components/backup/use-backup-status'
import { SettingsCard } from './SettingsCard'

const errorText = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback

/** Respaldos: en la principal, configurarlos, hacerlos y restaurarlos; en la otra PC, su copia diaria. */
export function BackupsCard(): ReactElement | null {
  const { info } = useSystem()
  const { status, reload } = useBackupStatus()
  if (!info || !status) return null
  if (info.mode === 'secundaria') return <SecondaryBackups status={status} />
  if (!status.configured) return <SetupBackups status={status} onDone={reload} />
  if (!status.keyReady) return <UnlockBackups onDone={reload} />
  return <PrincipalBackups status={status} reload={reload} />
}

const DESCRIPTION =
  'La información se respalda sola todos los días en esta PC, con candado. La otra PC guarda una copia cada día.'

/* ------------------------------------------------------------------ */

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

function Row({ label, children }: Readonly<{ label: string; children: ReactNode }>): ReactElement {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold break-all">{children}</dd>
    </>
  )
}

function LastBackupLine({ entry }: Readonly<{ entry: BackupLogEntry | null }>): ReactElement {
  if (!entry) return <>Todavía no hay</>
  return (
    <>
      {formatDateTime(entry.createdAt)}
      {entry.verified && <span className="ml-2 font-normal text-success">✓ revisado</span>}
    </>
  )
}

/** Contraseña dos veces, con el aviso de cuántos caracteres faltan. */
function NewPasswordFields({
  value,
  confirm,
  onChange,
  onConfirm,
  min,
  autoFocus = false
}: Readonly<{
  value: string
  confirm: string
  onChange: (v: string) => void
  onConfirm: (v: string) => void
  min: number
  /** Solo en diálogos: en la tarjeta movería la página de Configuración hasta aquí */
  autoFocus?: boolean
}>): ReactElement {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="backup-pass">Contraseña de respaldos ({min} caracteres o más)</Label>
        <PasswordInput id="backup-pass" value={value} onChange={onChange} autoFocus={autoFocus} />
        {value.length > 0 && value.length < min && (
          <p className="text-base font-semibold text-destructive">
            Le faltan {min - value.length} caracteres.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="backup-pass2">Escríbela otra vez</Label>
        <PasswordInput id="backup-pass2" value={confirm} onChange={onConfirm} />
        {confirm.length > 0 && confirm !== value && (
          <p className="text-base font-semibold text-destructive">
            Las dos contraseñas no son iguales.
          </p>
        )}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */

/** Principal sin respaldos (por ejemplo, una instalación de antes): activarlos. */
function SetupBackups({
  status,
  onDone
}: Readonly<{ status: BackupStatus; onDone: () => void }>): ReactElement {
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [code, setCode] = useState('')
  const [folder, setFolder] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const min = status.passwordMin
  const ready = password.length >= min && password === password2 && code.trim().length >= 20

  async function save(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await api('/backup/setup', {
        method: 'POST',
        body: JSON.stringify({ password, recoveryCode: code, folder: folder ?? undefined })
      })
      toast({ title: 'Respaldos activados', description: 'Ya se hizo el primer respaldo.' })
      onDone()
    } catch (err) {
      if (!isCancelledPin(err)) setError(errorText(err, 'No se pudieron activar los respaldos.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsCard title="Respaldos" description={DESCRIPTION}>
      <form
        className="flex max-w-xl flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !busy) void save()
        }}
      >
        <p className="flex items-start gap-3 rounded-xl border-2 border-warning px-4 py-3 text-base font-semibold">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          Los respaldos no están activados. Actívalos para no perder la información si la PC se
          descompone.
        </p>
        <NewPasswordFields
          value={password}
          confirm={password2}
          onChange={setPassword}
          onConfirm={setPassword2}
          min={min}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="backup-code">Código de la etiqueta de recuperación</Label>
          <Input
            id="backup-code"
            value={code}
            maxLength={30}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
            className="h-12 font-mono text-lg tracking-wider"
            autoComplete="off"
            spellCheck={false}
          />
          <p className="text-base text-muted-foreground">
            Es la etiqueta que se imprimió al instalar. Si no la encuentras, haz una nueva abajo en
            «Etiqueta nueva» después de activar, o en PIN del encargado.
          </p>
        </div>
        <FolderPicker folder={folder ?? status.defaultFolder} onPick={setFolder} />
        <ErrorBox message={error} />
        <Button type="submit" disabled={!ready || busy} className="self-start">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          {busy ? 'Activando…' : 'Activar respaldos'}
        </Button>
      </form>
    </SettingsCard>
  )
}

function FolderPicker({
  folder,
  onPick
}: Readonly<{ folder: string; onPick: (f: string) => void }>): ReactElement {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-secondary px-5 py-4">
      <span className="text-base text-muted-foreground">Los respaldos se guardan en:</span>
      <span className="font-mono text-base break-all">{folder}</span>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => void window.chentel.chooseFolder(folder).then((f) => f && onPick(f))}
      >
        <FolderOpen aria-hidden /> Elegir otra carpeta
      </Button>
    </div>
  )
}

/* ------------------------------------------------------------------ */

/** La PC perdió la llave guardada: se vuelve a sacar con la contraseña o la etiqueta. */
function UnlockBackups({ onDone }: Readonly<{ onDone: () => void }>): ReactElement {
  const [secret, setSecret] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function unlock(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await api('/backup/unlock', { method: 'POST', body: JSON.stringify({ secret }) })
      toast({ title: 'Respaldos funcionando otra vez' })
      onDone()
    } catch (err) {
      if (!isCancelledPin(err)) setError(errorText(err, 'No se pudo.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsCard title="Respaldos" description={DESCRIPTION}>
      <form
        className="flex max-w-xl flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (secret.trim() && !busy) void unlock()
        }}
      >
        <p className="flex items-start gap-3 rounded-xl border-2 border-warning px-4 py-3 text-base font-semibold">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          Los respaldos están detenidos en esta PC. Escribe la contraseña de respaldos (o el código
          de la etiqueta de recuperación) para que sigan.
        </p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="backup-unlock">Contraseña de respaldos o código de la etiqueta</Label>
          <PasswordInput id="backup-unlock" value={secret} onChange={setSecret} />
        </div>
        <ErrorBox message={error} />
        <Button type="submit" disabled={!secret.trim() || busy} className="self-start">
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Seguir respaldando
        </Button>
      </form>
    </SettingsCard>
  )
}

/* ------------------------------------------------------------------ */

function PrincipalBackups({
  status,
  reload
}: Readonly<{ status: BackupStatus; reload: () => void }>): ReactElement {
  const [running, setRunning] = useState(false)
  const [dialog, setDialog] = useState<null | 'restore' | 'password' | 'label'>(null)
  const problem = backupProblem(status)
  const failed = status.last && !status.last.ok ? status.last : null

  async function runNow(): Promise<void> {
    setRunning(true)
    try {
      await api('/backup/run', { method: 'POST' })
      toast({ title: 'Respaldo hecho y revisado' })
    } catch (err) {
      toast({
        title: 'No se pudo respaldar',
        description: errorText(err, ''),
        variant: 'destructive'
      })
    } finally {
      setRunning(false)
      reload()
    }
  }

  async function changeFolder(): Promise<void> {
    const folder = await window.chentel.chooseFolder(status.folder ?? status.defaultFolder)
    if (!folder) return
    try {
      await api('/backup/folder', { method: 'PUT', body: JSON.stringify({ folder }) })
      toast({ title: 'Carpeta cambiada', description: 'Los respaldos nuevos se guardan ahí.' })
      reload()
    } catch (err) {
      if (!isCancelledPin(err))
        toast({
          title: 'No se pudo cambiar',
          description: errorText(err, ''),
          variant: 'destructive'
        })
    }
  }

  async function openRestore(): Promise<void> {
    try {
      // El PIN se pide antes de empezar, no al final
      await api('/admin/check', { method: 'POST' })
      setDialog('restore')
    } catch (err) {
      if (!isCancelledPin(err))
        toast({ title: 'No se pudo', description: errorText(err, ''), variant: 'destructive' })
    }
  }

  return (
    <SettingsCard title="Respaldos" description={DESCRIPTION}>
      <div className="flex flex-col gap-5">
        {problem ? (
          <p className="flex items-start gap-3 rounded-xl border-2 border-warning px-4 py-3 text-lg font-semibold">
            <AlertTriangle className="mt-0.5 size-6 shrink-0 text-warning" aria-hidden />
            {problem}
          </p>
        ) : (
          <p className="flex items-center gap-3 text-lg font-semibold text-success">
            <CheckCircle2 className="size-6" aria-hidden /> Los respaldos están al día.
          </p>
        )}

        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-base">
          <Row label="Último respaldo bueno">
            <LastBackupLine entry={status.lastOk} />
          </Row>
          {failed && (
            <Row label="Último intento">
              <span className="text-destructive">
                {formatDateTime(failed.createdAt)} — falló: {failed.error}
              </span>
            </Row>
          )}
          <Row label="Copia en la otra PC">
            {status.remoteCopy
              ? `${formatDateTime(status.remoteCopy.createdAt)} (${status.remoteCopy.device ?? 'otra PC'})`
              : 'Todavía no hay'}
          </Row>
          <Row label="Carpeta">
            <span className="font-mono font-normal">{status.folder}</span>
          </Row>
          <Row label="Respaldos guardados">{status.files.length}</Row>
        </dl>

        <div className="flex flex-wrap gap-3">
          <Button disabled={running || status.running} onClick={() => void runNow()}>
            {running || status.running ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Save aria-hidden />
            )}
            {running || status.running ? 'Respaldando…' : 'Respaldar ahora'}
          </Button>
          <Button variant="outline" onClick={() => void openRestore()}>
            <ArchiveRestore aria-hidden /> Restaurar…
          </Button>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            onClick={() => status.folder && void window.chentel.openFolder(status.folder)}
          >
            <FolderOpen aria-hidden /> Abrir carpeta
          </Button>
          <Button variant="outline" onClick={() => void changeFolder()}>
            <FolderOpen aria-hidden /> Cambiar carpeta
          </Button>
          <Button variant="outline" onClick={() => setDialog('password')}>
            <KeyRound aria-hidden /> Cambiar contraseña
          </Button>
          <Button variant="outline" onClick={() => setDialog('label')}>
            <Tag aria-hidden /> Etiqueta nueva
          </Button>
        </div>
      </div>

      <Dialog open={dialog === 'restore'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-2xl">Restaurar un respaldo</DialogTitle>
            <DialogDescription className="text-base">
              Regresa toda la información a como estaba el día del respaldo.
            </DialogDescription>
          </DialogHeader>
          {dialog === 'restore' && (
            <RestoreFlow
              folder={status.folder}
              files={status.files}
              onCancel={() => setDialog(null)}
              onDone={() => {
                setDialog(null)
                toast({
                  title: 'Respaldo restaurado',
                  description: 'El sistema arrancó con esa información.'
                })
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <ChangePasswordDialog
        open={dialog === 'password'}
        min={status.passwordMin}
        onClose={() => setDialog(null)}
      />
      <NewLabelDialog open={dialog === 'label'} onClose={() => setDialog(null)} />
    </SettingsCard>
  )
}

function ChangePasswordDialog({
  open,
  min,
  onClose
}: Readonly<{ open: boolean; min: number; onClose: () => void }>): ReactElement {
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = password.length >= min && password === password2

  function close(): void {
    setPassword('')
    setPassword2('')
    setError(null)
    onClose()
  }

  async function save(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await api('/backup/password', { method: 'POST', body: JSON.stringify({ password }) })
      toast({
        title: 'Contraseña cambiada',
        description: 'Los respaldos de antes se abren con la contraseña anterior o con la etiqueta.'
      })
      close()
    } catch (err) {
      if (!isCancelledPin(err)) setError(errorText(err, 'No se pudo cambiar.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-2xl">Contraseña de respaldos nueva</DialogTitle>
          <DialogDescription className="text-base">
            Sirve para los respaldos que se hagan desde ahora.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && !busy) void save()
          }}
        >
          <NewPasswordFields
            autoFocus
            value={password}
            confirm={password2}
            onChange={setPassword}
            onConfirm={setPassword2}
            min={min}
          />
          <ErrorBox message={error} />
          <Button size="lg" type="submit" disabled={!ready || busy} className="self-start">
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Guardar contraseña
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function NewLabelDialog({
  open,
  onClose
}: Readonly<{ open: boolean; onClose: () => void }>): ReactElement {
  const [code, setCode] = useState<string | null>(null)
  const [businessName, setBusinessName] = useState('')
  const [lastFive, setLastFive] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close(): void {
    if (code && !matchesLastGroup(code, lastFive)) return
    setCode(null)
    setLastFive('')
    setError(null)
    onClose()
  }

  async function create(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const [r, settings] = await Promise.all([
        api<{ code: string }>('/backup/new-recovery', { method: 'POST' }),
        api<{ businessName: string }>('/settings')
      ])
      setBusinessName(settings.businessName)
      setCode(r.code)
    } catch (err) {
      if (!isCancelledPin(err)) setError(errorText(err, 'No se pudo hacer la etiqueta.'))
    } finally {
      setBusy(false)
    }
  }

  const confirmed = matchesLastGroup(code, lastFive)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-xl" showCloseButton={!code}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Etiqueta de recuperación nueva</DialogTitle>
          <DialogDescription className="text-base">
            {code
              ? 'Imprímela ahora: este código no se vuelve a mostrar.'
              : 'Para cuando se pierde la etiqueta. La etiqueta anterior deja de servir para el PIN y para los respaldos nuevos (los respaldos de antes se siguen abriendo con ella).'}
          </DialogDescription>
        </DialogHeader>
        {!code ? (
          <>
            <ErrorBox message={error} />
            <div className="flex flex-wrap gap-3">
              <Button size="lg" disabled={busy} onClick={() => void create()}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Tag aria-hidden />}
                Hacer etiqueta nueva
              </Button>
              <Button size="lg" variant="ghost" onClick={close}>
                Cancelar
              </Button>
            </div>
          </>
        ) : (
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault()
              if (confirmed) close()
            }}
          >
            <RecoveryLabel code={code} businessName={businessName} />
            <div className="flex flex-col gap-2 border-t border-border pt-5">
              <Label htmlFor="label-last5">
                Para confirmar, escribe los últimos 5 caracteres de la etiqueta
              </Label>
              <Input
                id="label-last5"
                value={lastFive}
                maxLength={6}
                onChange={(e) => setLastFive(e.target.value.toUpperCase())}
                className="h-14 w-56 text-center font-mono text-2xl tracking-widest"
                autoComplete="off"
                spellCheck={false}
              />
              {lastFive.length >= 5 && !confirmed && (
                <p className="text-base font-semibold text-destructive">
                  No coincide con el final del código.
                </p>
              )}
            </div>
            <Button size="lg" type="submit" disabled={!confirmed} className="self-start">
              Listo, ya la guardé
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */

function SecondaryBackups({ status }: Readonly<{ status: BackupStatus }>): ReactElement {
  const { info } = useSystem()
  const [copying, setCopying] = useState(false)
  const problem = backupProblem(status)
  const copy = info?.secondaryCopy ?? null

  async function copyNow(): Promise<void> {
    setCopying(true)
    const r = await window.chentel.copyBackupNow()
    setCopying(false)
    if (r.ok) toast({ title: 'Copia guardada en esta PC' })
    else toast({ title: 'No se pudo copiar', description: r.error, variant: 'destructive' })
  }

  return (
    <SettingsCard
      title="Respaldos"
      description="La PC principal hace los respaldos. Esta PC guarda una copia cada día por si la principal se descompone."
    >
      <div className="flex flex-col gap-5">
        {problem && (
          <p className="flex items-start gap-3 rounded-xl border-2 border-warning px-4 py-3 text-lg font-semibold">
            <AlertTriangle className="mt-0.5 size-6 shrink-0 text-warning" aria-hidden />
            En la PC principal: {problem} Avisa al encargado.
          </p>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-base">
          <Row label="Último respaldo de la principal">
            <LastBackupLine entry={status.lastOk} />
          </Row>
          <Row label="Copia en esta PC">
            {copy ? formatDateTime(copy.lastAt) : 'Todavía no hay'}
          </Row>
          <Row label="Carpeta de la copia">
            <span className="font-mono font-normal">{info?.backupDir}</span>
          </Row>
        </dl>
        <div className="flex flex-wrap gap-3">
          <Button disabled={copying} onClick={() => void copyNow()}>
            {copying ? <Loader2 className="animate-spin" aria-hidden /> : <Copy aria-hidden />}
            {copying ? 'Copiando…' : 'Copiar ahora'}
          </Button>
          <Button
            variant="outline"
            onClick={() => info?.backupDir && void window.chentel.openFolder(info.backupDir)}
          >
            <FolderOpen aria-hidden /> Abrir carpeta
          </Button>
        </div>
        <p className="text-base text-muted-foreground">
          Para restaurar un respaldo se usa la PC principal (o una PC nueva con «Recuperar desde un
          respaldo»).
        </p>
      </div>
    </SettingsCard>
  )
}
