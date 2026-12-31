import { useState, type ReactElement, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BellRing,
  CircleCheck,
  CircleCheckBig,
  ClipboardList,
  Hourglass,
  MessageCircleWarning,
  Wrench,
  X,
  type LucideIcon
} from 'lucide-react'
import { DateButton, PeriodSteps } from '@/components/common/PeriodPicker'
import { FailedNoticesDialog } from '@/components/notes/FailedNoticesDialog'
import { RemindersDialog } from '@/components/notes/RemindersDialog'
import { daysLabel, daysSince } from '@/lib/notes'
import {
  PENDING_LABEL,
  pendingHeadline,
  pendingParts,
  usePending,
  type PendingKind
} from '@/lib/pending'
import { periodName, SHORT_PRESETS } from '@/lib/period'
import { cn } from '@/lib/utils'

const LOOK: Record<PendingKind, { icon: LucideIcon; className: string }> = {
  open: { icon: ClipboardList, className: 'border-border bg-card' },
  repair: { icon: Wrench, className: 'border-amber-400 bg-amber-100 text-amber-950' },
  notify: { icon: CircleCheckBig, className: 'border-blue-400 bg-blue-100 text-blue-950' },
  pickup: { icon: Hourglass, className: 'border-blue-300 bg-card text-foreground' }
}

function Chip({
  icon: Icon,
  className,
  title,
  pressed,
  onClick,
  children
}: Readonly<{
  icon?: LucideIcon
  className?: string
  title: string
  /** La lista ya enseña solo estas: otro clic las quita */
  pressed?: boolean
  onClick: () => void
  children: ReactNode
}>): ReactElement {
  return (
    <button
      type="button"
      title={pressed ? 'Quitar y ver todas' : title}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-base font-semibold whitespace-nowrap transition-[filter] outline-none hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-ring/40',
        pressed ? 'border-primary bg-primary text-primary-foreground' : className
      )}
    >
      {/* La × en lugar del ícono: el botón no cambia de tamaño y nada se mueve */}
      {pressed ? (
        <X className="size-4 shrink-0" strokeWidth={3} aria-hidden />
      ) : (
        Icon && <Icon className="size-4 shrink-0" aria-hidden />
      )}
      {children}
    </button>
  )
}

/**
 * La única barra de avisos de Notas: cuánto falta de lo que entró en el día, la semana o el mes,
 * y los WhatsApp que esperan a alguien. Cada dato es un botón que enseña justo esas notas.
 */
export function PendingBar({
  shown,
  onShow
}: Readonly<{
  /** Lo que la lista está enseñando */
  shown: PendingKind | null
  /** null: quitar el filtro */
  onShow: (kind: PendingKind | null) => void
}>): ReactElement | null {
  const navigate = useNavigate()
  const { period, setPeriod, data, reload } = usePending()
  const [dialog, setDialog] = useState<'failed' | 'remind' | null>(null)
  if (!data) return null

  const done = data.received - data.open
  const allDone = data.received > 0 && data.open === 0
  const oldestDays = data.oldest ? daysSince(data.oldest.date) : 0
  const { failedNotices, remind, remindDays } = data
  const headline = pendingHeadline(data)
  const choose = (kind: PendingKind): void => onShow(shown === kind ? null : kind)
  const close = (): void => {
    setDialog(null)
    reload()
  }
  // Si se eligió uno y ya no queda ninguno, su botón se queda para poder quitarlo
  const parts = pendingParts(data)
  if (shown && shown !== 'open' && !parts.some((p) => p.kind === shown))
    parts.push({ kind: shown, text: PENDING_LABEL[shown] })

  return (
    <section
      aria-label="Pendientes"
      className={cn(
        'relative flex shrink-0 items-start gap-3 overflow-hidden rounded-xl border px-4 pt-2',
        data.open > 0 ? 'pb-3.5' : 'pb-2',
        allDone ? 'border-[#0f7b0f]/20 bg-[#dff6dd]' : 'border-border bg-card'
      )}
    >
      <div className="flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1.5">
        {allDone && <CircleCheck className="size-6 shrink-0 text-success" aria-hidden />}
        <h2 className="mr-2 text-lg font-bold">
          {data.open > 0 || shown === 'open' ? (
            <button
              type="button"
              title={shown === 'open' ? 'Quitar y ver todas' : 'Ver cuáles'}
              aria-pressed={shown === 'open'}
              onClick={() => choose('open')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-full text-left underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                shown === 'open'
                  ? 'bg-primary px-3 text-primary-foreground'
                  : 'decoration-2 hover:underline'
              )}
            >
              {headline}
              {shown === 'open' && <X className="size-4" strokeWidth={3} aria-hidden />}
            </button>
          ) : (
            headline
          )}
        </h2>
        {parts.map((p) => (
          <Chip
            key={p.kind}
            {...LOOK[p.kind]}
            title="Ver cuáles"
            pressed={shown === p.kind}
            onClick={() => choose(p.kind)}
          >
            {p.text}
          </Chip>
        ))}
        {failedNotices > 0 && (
          <Chip
            icon={MessageCircleWarning}
            className="border-red-400 bg-red-100 text-red-950"
            title="A esos clientes no les llegó el WhatsApp: ver cuáles"
            onClick={() => setDialog('failed')}
          >
            {failedNotices === 1 ? '1 aviso no salió' : `${failedNotices} avisos no salieron`}
          </Chip>
        )}
        {remind > 0 && (
          <Chip
            icon={BellRing}
            className="border-border bg-card"
            title={`Listos desde hace ${daysLabel(remindDays).toLowerCase()} o más: ver y mandar recordatorio`}
            onClick={() => setDialog('remind')}
          >
            {remind === 1 ? 'Recordarle a 1 cliente' : `Recordarles a ${remind} clientes`}
          </Chip>
        )}
        {data.oldest && oldestDays > 0 && (
          <button
            type="button"
            title="Abrir la nota"
            onClick={() => void navigate(`/notes/${data.oldest?.noteId}`)}
            className="cursor-pointer rounded px-1 text-base whitespace-nowrap underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            El más atrasado: <b>{data.oldest.ticketNumber}</b>, {daysLabel(oldestDays)}
          </button>
        )}
      </div>

      <PeriodSteps value={period} onChange={setPeriod}>
        <DateButton
          value={period}
          onChange={setPeriod}
          presets={SHORT_PRESETS}
          label={`Pendientes de: ${periodName(period)}`}
          className="h-9 px-3 has-[>svg]:px-3"
        >
          {period.kind === 'picked' ? 'Cambiar' : periodName(period)}
        </DateButton>
      </PeriodSteps>

      {/* Cuánto va: se llena conforme se entregan */}
      {data.open > 0 && (
        <span
          role="img"
          aria-label={`${done} de ${data.received} ya salieron`}
          title={`${done} de ${data.received} ya salieron`}
          className="absolute inset-x-0 bottom-0 h-1.5 bg-black/10"
        >
          <span
            className="block h-full bg-emerald-600"
            style={{ width: `${(done / data.received) * 100}%` }}
          />
        </span>
      )}
      {dialog === 'failed' && <FailedNoticesDialog onClose={close} />}
      {dialog === 'remind' && <RemindersDialog onClose={close} />}
    </section>
  )
}
