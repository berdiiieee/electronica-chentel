import { useEffect, useState, type ReactElement } from 'react'
import { SuggestInput } from '@/components/common/SuggestInput'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { formatDate, formatPhone } from '@/lib/format'
import { ID_MAX, type NoteLabel } from '@/lib/labels'

type Lookup =
  /** Lo escrito no es el ID de una nota ("CARGADOR 3"), o todavía no se busca */
  | { status: 'none' }
  | { status: 'found'; notes: NoteLabel[] }
  | { status: 'missing' }
  | { status: 'failed' }

const HINT: Record<Lookup['status'], string> = {
  none: 'Si es el de una nota, te sugiere sus datos',
  found: 'Si es el de una nota, te sugiere sus datos',
  missing: 'No hay ninguna nota con ese ID',
  failed: 'No se pudo buscar la nota'
}

/** Busca la nota que tiene ese ID mientras se escribe. */
function useNoteLookup(code: string): Lookup {
  const key = code.trim()
  const [last, setLast] = useState<{ key: string; result: Lookup } | null>(null)
  useEffect(() => {
    if (!key) return
    let current = true
    const done = (result: Lookup): void => {
      if (current) setLast({ key, result })
    }
    const timer = setTimeout(() => {
      api<NoteLabel[] | null>(`/labels/note?code=${encodeURIComponent(key)}`, { quiet: true })
        .then((notes) => {
          if (!notes) done({ status: 'none' })
          else done(notes.length > 0 ? { status: 'found', notes } : { status: 'missing' })
        })
        .catch(() => done({ status: 'failed' }))
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [key])
  return key && last?.key === key ? last.result : { status: 'none' }
}

/**
 * El ID de una etiqueta hecha a mano. Si es el de una nota, sugiere ahí mismo sus datos (un
 * renglón por aparato): con Enter o un clic se llenan los demás campos. No obliga: también se
 * puede seguir escribiendo.
 */
export function IdField({
  value,
  onChange,
  onPick
}: Readonly<{
  value: string
  onChange: (code: string) => void
  onPick: (note: NoteLabel) => void
}>): ReactElement {
  const lookup = useNoteLookup(value)

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="l-code">ID *</Label>
      <SuggestInput
        id="l-code"
        autoFocus
        maxLength={ID_MAX.code}
        placeholder="Ej. 1012"
        value={value}
        onChange={onChange}
        options={lookup.status === 'found' ? lookup.notes : []}
        optionKey={(n) => n.code}
        renderOption={(n) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold">
              {n.code} · {n.clientName}
            </span>
            <span className="truncate">{[n.device, n.defect].filter(Boolean).join(' · ')}</span>
            <span className="text-sm text-muted-foreground">
              {n.phone && `${formatPhone(n.phone)} · `}
              {formatDate(n.date)}
            </span>
          </span>
        )}
        // Es un solo ID: la primera ya sale marcada y basta con Enter
        autoHighlight
        // Con "Cambiar algo" ya vienen los datos: la lista los taparía
        openOnFocus={false}
        // El nombre y la falla no caben en el ancho del campo
        listClassName="w-max max-w-[32rem] min-w-full"
        onChoose={onPick}
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {HINT[lookup.status]}
      </p>
    </div>
  )
}
