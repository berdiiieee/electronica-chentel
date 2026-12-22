import { useState, type ReactElement } from 'react'
import { AlertTriangle, FileArchive, FolderOpen, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDateTime } from '@/lib/format'
import { useAdmin } from '@/components/admin/admin-context'
import { PasswordInput } from './PasswordInput'

type BackupInfo = Extract<
  Awaited<ReturnType<typeof window.chentel.inspectBackup>>,
  { ok: true }
>['info']
interface Verified {
  notes: number
  clients: number
  lastFolio: string | null
  info: BackupInfo
}

/**
 * Restaurar un respaldo, en pasos: elegir → abrir con la contraseña o la
 * etiqueta → ver qué trae → confirmar. `wizard`: PC nueva (pide el nombre de la PC).
 */
export function RestoreFlow({
  wizard = false,
  folder,
  files = [],
  onCancel,
  onDone
}: Readonly<{
  wizard?: boolean
  folder?: string | null
  files?: Array<{ name: string; date: string }>
  onCancel: () => void
  onDone: () => void
}>): ReactElement {
  const { requestAdmin } = useAdmin()
  const [info, setInfo] = useState<BackupInfo | null>(null)
  const [secret, setSecret] = useState('')
  const [verified, setVerified] = useState<Verified | null>(null)
  const [deviceName, setDeviceName] = useState('Taller')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function choose(name?: string): Promise<void> {
    setError(null)
    const r =
      name && folder
        ? await window.chentel.inspectBackup(folder, name)
        : await window.chentel.pickBackupFile(folder ?? undefined)
    if (!r) return
    if (!r.ok) {
      setError(r.error)
      return
    }
    setInfo(r.info)
    setSecret('')
  }

  async function unlock(): Promise<void> {
    if (!info) return
    setBusy(true)
    setError(null)
    const r = await window.chentel.unlockBackup(info.file, secret)
    setBusy(false)
    if (!r.ok) setError(r.error)
    else setVerified(r.summary)
  }

  async function apply(): Promise<void> {
    setBusy(true)
    setError(null)
    let r = await window.chentel.restoreBackup(wizard ? deviceName : undefined)
    if (!r.ok && r.code === 'ADMIN_REQUIRED' && (await requestAdmin())) {
      r = await window.chentel.restoreBackup(wizard ? deviceName : undefined)
    }
    setBusy(false)
    if (r.ok) onDone()
    else if (r.code !== 'ADMIN_REQUIRED') setError(r.error)
  }

  const errorBox = error && (
    <p
      role="alert"
      className="rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-destructive"
    >
      {error}
    </p>
  )

  // 1. Elegir el respaldo
  if (!info) {
    return (
      <div className="flex flex-col gap-4">
        {files.length > 0 && (
          <>
            <p className="text-base text-muted-foreground">
              Respaldos en la carpeta (el más nuevo primero):
            </p>
            <ul className="max-h-72 divide-y divide-border overflow-auto rounded-xl border border-border">
              {files.map((f) => (
                <li key={f.name}>
                  <button
                    type="button"
                    onClick={() => void choose(f.name)}
                    className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-accent"
                  >
                    <FileArchive className="size-5 text-primary" aria-hidden />
                    <span className="text-lg font-semibold">{formatDateTime(f.date)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {errorBox}
        <div className="flex flex-wrap gap-3">
          <Button
            variant={files.length ? 'outline' : 'default'}
            size="lg"
            onClick={() => void choose()}
          >
            <FolderOpen aria-hidden />{' '}
            {files.length ? 'Elegir otro archivo…' : 'Elegir el archivo del respaldo…'}
          </Button>
          <Button variant="ghost" size="lg" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </div>
    )
  }

  const facts = (v: { notes: number; clients: number; lastFolio: string | null }): ReactElement => (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl bg-secondary px-5 py-4 text-base">
      <dt className="text-muted-foreground">Fecha del respaldo</dt>
      <dd className="font-semibold">{formatDateTime(info.createdAt)}</dd>
      <dt className="text-muted-foreground">Hecho en la PC</dt>
      <dd className="font-semibold">{info.device}</dd>
      <dt className="text-muted-foreground">Notas</dt>
      <dd className="font-semibold">{v.notes}</dd>
      <dt className="text-muted-foreground">Clientes</dt>
      <dd className="font-semibold">{v.clients}</dd>
      <dt className="text-muted-foreground">Último folio</dt>
      <dd className="font-semibold">{v.lastFolio ?? '—'}</dd>
    </dl>
  )

  // 2. Abrirlo con la contraseña o la etiqueta
  if (!verified) {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (secret.trim() && !busy) void unlock()
        }}
      >
        {facts(info)}
        <div className="flex flex-col gap-2">
          <Label htmlFor="restore-secret">
            Contraseña de respaldos o código de la etiqueta de recuperación
          </Label>
          <PasswordInput id="restore-secret" value={secret} onChange={setSecret} autoFocus />
        </div>
        {errorBox}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="lg" disabled={!secret.trim() || busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            {busy ? 'Abriendo y revisando…' : 'Abrir respaldo'}
          </Button>
          <Button type="button" variant="ghost" size="lg" onClick={() => setInfo(null)}>
            Elegir otro
          </Button>
        </div>
      </form>
    )
  }

  // 3. Confirmar
  return (
    <div className="flex flex-col gap-4">
      <p className="text-base font-semibold text-success">
        ✓ El respaldo se abrió y está completo.
      </p>
      {facts(verified)}
      {wizard ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="restore-device">Nombre de esta PC</Label>
          <Input
            id="restore-device"
            value={deviceName}
            maxLength={40}
            onChange={(e) => setDeviceName(e.target.value)}
            className="h-12 w-72 text-lg"
          />
          <p className="text-base text-muted-foreground">
            Esta computadora quedará como la PC principal. El PIN del encargado y la contraseña de
            respaldos serán los que había en el respaldo. Si hay otra PC, habrá que enlazarla otra
            vez.
          </p>
        </div>
      ) : (
        <p className="flex items-start gap-3 rounded-xl border-2 border-warning px-4 py-3 text-base">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <span>
            Todo regresará a como estaba el <strong>{formatDateTime(info.createdAt)}</strong>: lo
            que se guardó después se pierde. La información actual se guarda aparte por si acaso. El
            programa se detiene unos segundos en las dos PCs.
          </span>
        </p>
      )}
      {errorBox}
      <div className="flex flex-wrap gap-3">
        <Button
          size="lg"
          variant={wizard ? 'default' : 'destructive'}
          disabled={busy}
          onClick={() => void apply()}
        >
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {busy
            ? 'Restaurando…'
            : wizard
              ? 'Recuperar la información'
              : 'Sí, restaurar este respaldo'}
        </Button>
        <Button variant="ghost" size="lg" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
