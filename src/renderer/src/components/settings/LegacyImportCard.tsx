import { useState, type ReactElement, type ReactNode } from 'react'
import { CheckCircle2, FileInput, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { api, isCancelledPin } from '@/lib/api'
import { useSystem } from '@/lib/system'
import { SettingsCard } from './SettingsCard'

interface LegacyPreview {
  file: string
  clients: {
    total: number
    new: number
    existing: number
    merged: number
    incompletePhones: number
  }
  notes: {
    total: number
    new: number
    advance: number
    unchanged: number
    conflicts: string[]
    byStatus: { pending: number; completed: number; delivered: number }
    firstDate: string | null
    lastDate: string | null
  }
  /** Nombres que se acomodan en lo ya traído: otros nombres del cliente y el de cada nota */
  names: { clients: number; notes: number }
  lastTicket: string | null
  nextTicket: string
  photos: number
}

type LegacyResult = LegacyPreview & { savedCopy: string }

const n = (v: number): string => v.toLocaleString('es-MX')
const day = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString('es-MX', { dateStyle: 'long' }) : '—'
/** "12 clientes y 30 notas" (solo lo que haya) */
const namesText = ({ clients, notes }: LegacyPreview['names']): string =>
  [
    clients > 0 && `${n(clients)} ${clients === 1 ? 'cliente' : 'clientes'}`,
    notes > 0 && `${n(notes)} ${notes === 1 ? 'nota' : 'notas'}`
  ]
    .filter(Boolean)
    .join(' y ')
const errorText = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback

function Row({ label, children }: Readonly<{ label: string; children: ReactNode }>): ReactElement {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </>
  )
}

/** Lo que trae el archivo, antes de tocar nada. */
function Summary({ p }: Readonly<{ p: LegacyPreview }>): ReactElement {
  const { notes, clients } = p
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-base">
      <Row label="Archivo">{p.file}</Row>
      <Row label="Clientes">
        {n(clients.total)}
        {clients.existing > 0 && ` (${n(clients.existing)} ya estaban)`}
      </Row>
      <Row label="Notas">
        {n(notes.total)}: {n(notes.byStatus.pending)} pendientes, {n(notes.byStatus.completed)}{' '}
        listas, {n(notes.byStatus.delivered)} entregadas
      </Row>
      <Row label="Fechas">
        Del {day(notes.firstDate)} al {day(notes.lastDate)}
      </Row>
      {(notes.unchanged > 0 || notes.advance > 0) && (
        <Row label="Ya traídas antes">
          {n(notes.unchanged + notes.advance)}
          {notes.advance > 0 && ` (se actualizan ${n(notes.advance)} que avanzaron)`}
        </Row>
      )}
      <Row label="Notas nuevas que se agregan">{n(notes.new)}</Row>
      {p.names.clients + p.names.notes > 0 && (
        <Row label="Nombres que se acomodan">{namesText(p.names)}</Row>
      )}
      <Row label="La siguiente nota será">{p.nextTicket}</Row>
    </dl>
  )
}

function Warnings({ p }: Readonly<{ p: LegacyPreview }>): ReactElement | null {
  const items: string[] = []
  if (p.clients.merged > 0)
    items.push(
      `${n(p.clients.merged)} clientes estaban repetidos con el mismo teléfono: se juntan en uno solo.`
    )
  if (p.clients.incompletePhones > 0)
    items.push(
      `${n(p.clients.incompletePhones)} clientes tienen el teléfono incompleto: revísalos después.`
    )
  if (p.notes.conflicts.length > 0)
    items.push(
      `No se traen ${n(p.notes.conflicts.length)} notas porque su número ya se usó en este programa: ${p.notes.conflicts.slice(0, 5).join(', ')}${p.notes.conflicts.length > 5 ? '…' : '.'}`
    )
  if (p.photos > 0) items.push(`Las fotos (${n(p.photos)}) no se traen.`)
  if (items.length === 0) return null
  return (
    <ul className="list-disc space-y-1 pl-6 text-base text-muted-foreground">
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  )
}

/** Traer clientes y notas del programa anterior (Servicio.accdb). Solo en la PC principal. */
export function LegacyImportCard(): ReactElement | null {
  const { info } = useSystem()
  const [preview, setPreview] = useState<LegacyPreview | null>(null)
  /** Ruta completa del archivo elegido (el resumen trae solo el nombre) */
  const [file, setFile] = useState<string | null>(null)
  const [result, setResult] = useState<LegacyResult | null>(null)
  const [busy, setBusy] = useState<'reading' | 'importing' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  if (info?.mode !== 'principal') return null

  async function pick(): Promise<void> {
    setError(null)
    setResult(null)
    const file = await window.chentel.pickLegacyFile()
    if (!file) return
    setBusy('reading')
    setPreview(null)
    setFile(file)
    try {
      setPreview(
        await api<LegacyPreview>('/legacy-import/preview', {
          method: 'POST',
          body: JSON.stringify({ file })
        })
      )
    } catch (err) {
      setError(errorText(err, 'No se pudo leer el archivo'))
    } finally {
      setBusy(null)
    }
  }

  async function run(): Promise<void> {
    if (!preview || !file) return
    setConfirming(false)
    setBusy('importing')
    setError(null)
    try {
      const r = await api<LegacyResult>('/legacy-import/run', {
        method: 'POST',
        body: JSON.stringify({ file })
      })
      setResult(r)
      setPreview(null)
    } catch (err) {
      if (!isCancelledPin(err)) setError(errorText(err, 'No se pudieron traer los datos'))
    } finally {
      setBusy(null)
    }
  }

  const nothingNew =
    preview &&
    preview.notes.new === 0 &&
    preview.notes.advance === 0 &&
    preview.names.clients + preview.names.notes === 0

  return (
    <SettingsCard
      title="Traer datos del programa anterior"
      description="Pasa los clientes y las notas del programa que usaban antes (el archivo Servicio.accdb). Cierra ese programa primero. Se puede repetir: no se duplica nada."
    >
      <div className="flex flex-col gap-4">
        {!preview && (
          <div>
            <Button variant="outline" onClick={() => void pick()} disabled={busy !== null}>
              {busy === 'reading' ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <FileInput aria-hidden />
              )}
              {busy === 'reading'
                ? 'Leyendo el archivo…'
                : 'Elegir el archivo del programa anterior'}
            </Button>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-destructive"
          >
            {error}
          </p>
        )}

        {preview && (
          <div className="flex flex-col gap-4 rounded-xl border border-border px-5 py-4">
            <p className="text-lg font-semibold">Esto trae el archivo:</p>
            <Summary p={preview} />
            <Warnings p={preview} />
            {nothingNew && (
              <p className="text-base font-semibold">No hay nada nuevo: todo ya se había traído.</p>
            )}
            <div className="flex flex-wrap gap-3">
              {!nothingNew && (
                <Button onClick={() => setConfirming(true)} disabled={busy !== null}>
                  {busy === 'importing' && <Loader2 className="animate-spin" aria-hidden />}
                  {busy === 'importing' ? 'Trayendo los datos…' : 'Traer los datos'}
                </Button>
              )}
              <Button variant="outline" onClick={() => setPreview(null)} disabled={busy !== null}>
                {nothingNew ? 'Listo' : 'Cancelar'}
              </Button>
            </div>
          </div>
        )}

        {result && (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-xl bg-emerald-50 px-5 py-4 text-base"
          >
            <p className="flex items-center gap-2 text-lg font-semibold text-emerald-800">
              <CheckCircle2 className="size-5" aria-hidden /> Listo, ya se trajeron los datos
            </p>
            <p>
              {n(result.notes.new)} notas nuevas y {n(result.clients.new)} clientes nuevos
              {result.notes.advance > 0 && `; se actualizaron ${n(result.notes.advance)} notas`}
              {result.names.clients + result.names.notes > 0 &&
                `; se acomodaron los nombres de ${namesText(result.names)}`}
              . La siguiente nota será {result.nextTicket}.
            </p>
            <p className="text-muted-foreground">
              Antes de traerlos se guardó una copia de cómo estaba todo, por si hay que regresar.
            </p>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title="¿Traer los datos del programa anterior?"
        description={`Se agregan ${preview ? n(preview.notes.new) : 0} notas y los clientes que falten${preview && preview.names.clients + preview.names.notes > 0 ? `, y se acomodan los nombres de ${namesText(preview.names)}` : ''}. Antes se guarda una copia de cómo está todo ahora.`}
        confirmLabel="Sí, traerlos"
        busy={busy === 'importing'}
        onConfirm={() => void run()}
        onCancel={() => setConfirming(false)}
      />
    </SettingsCard>
  )
}
