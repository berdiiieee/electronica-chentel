import { useState, type ReactElement } from 'react'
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
  DialogFooter,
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
import { InfoBar } from '@/components/common/InfoBar'
import { MissingFields } from '@/components/common/MissingFields'
import { withActivity } from '@/lib/activity'
import {
  SettingsGroup,
  SettingsLinkRow,
  SettingsLoading,
  SettingsRow,
  SettingsStatus
} from './rows'

const errorText = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback

/** Respaldos: en la principal, configurarlos, hacerlos y restaurarlos; en la otra PC, su copia diaria. */
export function BackupsCard(): ReactElement | null {
  const { info } = useSystem()
  const { status, error, reload } = useBackupStatus()
  if (!info || !status) return <SettingsLoading error={error} onRetry={reload} />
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
  return <InfoBar tone="error">{message}</InfoBar>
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
  const [newLabel, setNewLabel] = useState(false)
  const min = status.passwordMin
  const missing: string[] = []
  if (password.length < min) missing.push('la contraseña')
  if (!password2 || password !== password2) missing.push('repetirla igual')
  if (code.trim().length < 20) missing.push('el código de la etiqueta')
  const ready = missing.length === 0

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
    <SettingsGroup description={DESCRIPTION}>
      <InfoBar tone="warning" live={false}>
        Los respaldos no están activados. Actívalos para no perder la información si la PC se
        descompone.
      </InfoBar>
      <form
        className="flex flex-col gap-5 rounded-lg border border-border bg-card px-5 py-5 [&>*]:max-w-xl"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !busy) void save()
        }}
      >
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
            Es la etiqueta que se imprimió al instalar.{' '}
            <button
              type="button"
              onClick={() => setNewLabel(true)}
              className="cursor-pointer font-semibold text-foreground underline underline-offset-4 hover:text-primary-hover"
            >
              No la encuentro: hacer una nueva
            </button>
          </p>
        </div>
        <FolderPicker folder={folder ?? status.defaultFolder} onPick={setFolder} />
        <ErrorBox message={error} />
        <MissingFields missing={missing} />
        <Button type="submit" disabled={!ready || busy} className="self-start">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          {busy ? 'Activando…' : 'Activar respaldos'}
        </Button>
      </form>
      {/* Fuera del formulario: si no, "Listo, ya la guardé" también activaría los respaldos */}
      <NewLabelDialog
        open={newLabel}
        onClose={(made) => {
          setNewLabel(false)
          if (made) setCode(made)
        }}
      />
    </SettingsGroup>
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
    <SettingsGroup description={DESCRIPTION}>
      <InfoBar tone="warning" live={false}>
        Los respaldos están detenidos en esta PC. Escribe la contraseña de respaldos (o el código de
        la etiqueta de recuperación) para que sigan.
      </InfoBar>
      <form
        className="flex flex-col gap-5 rounded-lg border border-border bg-card px-5 py-5 [&>*]:max-w-xl"
        onSubmit={(e) => {
          e.preventDefault()
          if (secret.trim() && !busy) void unlock()
        }}
      >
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
    </SettingsGroup>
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
    <SettingsGroup description={DESCRIPTION}>
      <SettingsStatus
        id="opt-respaldar"
        icon={problem ? AlertTriangle : CheckCircle2}
        tone={problem ? 'warning' : 'success'}
        title={problem ?? 'Los respaldos están al día.'}
        description={
          <>
            Último respaldo bueno: <LastBackupLine entry={status.lastOk} />
          </>
        }
      >
        <Button disabled={running || status.running} onClick={() => void runNow()}>
          {running || status.running ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Save aria-hidden />
          )}
          {running || status.running ? 'Respaldando…' : 'Respaldar ahora'}
        </Button>
      </SettingsStatus>
      {failed && (
        <InfoBar tone="error" title="El último intento falló.">
          {formatDateTime(failed.createdAt)}: {failed.error}
        </InfoBar>
      )}
      <SettingsRow
        id="opt-restaurar"
        icon={ArchiveRestore}
        title="Restaurar un respaldo"
        description={`Regresa toda la información a como estaba ese día. Hay ${status.files.length} ${status.files.length === 1 ? 'guardado' : 'guardados'}.`}
      >
        <Button variant="outline" onClick={() => void openRestore()}>
          Restaurar…
        </Button>
      </SettingsRow>
      <SettingsRow
        icon={Copy}
        title="Copia en la otra PC"
        description={
          status.remoteCopy
            ? `${formatDateTime(status.remoteCopy.createdAt)} (${status.remoteCopy.device ?? 'otra PC'})`
            : 'Todavía no hay'
        }
      />
      <SettingsRow
        id="opt-carpeta"
        icon={FolderOpen}
        title="Carpeta"
        description={<span className="font-mono break-all">{status.folder}</span>}
      >
        <Button
          variant="outline"
          onClick={() => status.folder && void window.chentel.openFolder(status.folder)}
        >
          Abrir carpeta
        </Button>
        <Button variant="outline" onClick={() => void changeFolder()}>
          Cambiar carpeta
        </Button>
      </SettingsRow>
      <SettingsLinkRow
        id="opt-contrasena"
        icon={KeyRound}
        title="Cambiar contraseña"
        description="La que abre los respaldos que se hagan desde ahora"
        onClick={() => setDialog('password')}
      />
      <SettingsLinkRow
        id="opt-etiqueta-recuperacion"
        icon={Tag}
        title="Etiqueta nueva"
        description="Si se perdió la etiqueta con el código de recuperación"
        onClick={() => setDialog('label')}
      />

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
    </SettingsGroup>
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
          <DialogFooter>
            <Button size="lg" type="button" variant="outline" onClick={close} disabled={busy}>
              Cancelar
            </Button>
            <Button size="lg" type="submit" disabled={!ready || busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {busy ? 'Guardando…' : 'Guardar contraseña'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function NewLabelDialog({
  open,
  onClose
}: Readonly<{
  open: boolean
  /** Con el código si sí se hizo una etiqueta */
  onClose: (code?: string) => void
}>): ReactElement {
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
    onClose(code ?? undefined)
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
            <DialogFooter>
              <Button size="lg" variant="outline" onClick={close} disabled={busy}>
                Cancelar
              </Button>
              <Button size="lg" disabled={busy} onClick={() => void create()}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Tag aria-hidden />}
                {busy ? 'Haciendo la etiqueta…' : 'Hacer etiqueta nueva'}
              </Button>
            </DialogFooter>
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
            <DialogFooter>
              <Button size="lg" type="submit" disabled={!confirmed}>
                Listo, ya la guardé
              </Button>
            </DialogFooter>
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
    const r = await withActivity('Copiando el respaldo…', () => window.chentel.copyBackupNow())
    setCopying(false)
    if (r.ok) toast({ title: 'Copia guardada en esta PC' })
    else toast({ title: 'No se pudo copiar', description: r.error, variant: 'destructive' })
  }

  return (
    <SettingsGroup description="La PC principal hace los respaldos. Esta PC guarda una copia cada día por si la principal se descompone.">
      {problem && (
        <InfoBar tone="warning" title="En la PC principal:">
          {problem} Avisa al encargado.
        </InfoBar>
      )}
      <SettingsRow
        icon={Copy}
        title="Copia en esta PC"
        description={copy ? formatDateTime(copy.lastAt) : 'Todavía no hay'}
      >
        <Button disabled={copying} onClick={() => void copyNow()}>
          {copying && <Loader2 className="animate-spin" aria-hidden />}
          {copying ? 'Copiando…' : 'Copiar ahora'}
        </Button>
      </SettingsRow>
      <SettingsRow
        icon={Save}
        title="Último respaldo de la principal"
        description={<LastBackupLine entry={status.lastOk} />}
      />
      <SettingsRow
        icon={FolderOpen}
        title="Carpeta de la copia"
        description={<span className="font-mono break-all">{info?.backupDir}</span>}
      >
        <Button
          variant="outline"
          onClick={() => info?.backupDir && void window.chentel.openFolder(info.backupDir)}
        >
          Abrir carpeta
        </Button>
      </SettingsRow>
      <SettingsRow
        icon={ArchiveRestore}
        title="Para restaurar un respaldo"
        description="Se usa la PC principal (o una PC nueva con «Recuperar desde un respaldo»)."
      />
    </SettingsGroup>
  )
}
