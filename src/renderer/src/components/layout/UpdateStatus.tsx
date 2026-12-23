import type { ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpCircle, CheckCircle2, CircleAlert, Loader2 } from 'lucide-react'
import { useUpdateInfo } from '@/components/update/use-update'
import { cn } from '@/lib/utils'

/**
 * Cómo va la actualización, siempre a la vista en el encabezado: buscando, al día,
 * bajando la nueva, lista o con error. Antes no se veía nada hasta que la versión
 * nueva ya estaba bajada, y no se sabía si se estaba buscando o si ya era la más nueva.
 * Al darle clic lleva a Configuración → Versión del programa.
 */
export function UpdateStatus(): ReactElement | null {
  const update = useUpdateInfo()
  const navigate = useNavigate()
  if (!update) return null
  const { state, current } = update

  let icon: ReactElement = <ArrowUpCircle className="size-4" aria-hidden />
  let text: string
  /** Por qué falló (completo, al pasar el mouse) */
  let reason: string | null = null
  let tone = 'text-muted-foreground'
  switch (state.status) {
    case 'off':
      // En desarrollo y en Mac no se busca: solo se dice la versión
      text = `Versión ${current}`
      break
    case 'idle':
      if (state.upToDate) {
        icon = <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />
        text = `Versión ${current} · al día`
      } else text = `Versión ${current}`
      break
    case 'checking':
      icon = <Loader2 className="size-4 animate-spin" aria-hidden />
      text = 'Buscando actualización…'
      break
    case 'downloading':
      icon = <Loader2 className="size-4 animate-spin" aria-hidden />
      text = `Bajando la versión ${state.version}… ${state.percent}%`
      tone = 'text-emerald-800'
      break
    case 'ready':
      text = `Versión ${state.version} lista`
      tone = 'border-emerald-200 bg-emerald-50 text-emerald-800'
      break
    case 'installing':
      icon = <Loader2 className="size-4 animate-spin" aria-hidden />
      text = `Instalando la versión ${state.version}…`
      tone = 'border-emerald-200 bg-emerald-50 text-emerald-800'
      break
    case 'error':
      // Pudo fallar al buscar, al bajar o al instalar: aquí en corto, el motivo completo
      // al pasar el mouse y en Configuración
      icon = <CircleAlert className="size-4" aria-hidden />
      text = 'No se pudo actualizar'
      reason = state.message
      tone = 'border-amber-200 bg-amber-50 text-amber-800'
      break
  }

  return (
    <button
      type="button"
      title={reason ? `${text}: ${reason}` : `${text} · Ver la versión del programa`}
      aria-label={text}
      onClick={() => navigate('/settings', { state: { focus: 'version' } })}
      className={cn(
        'flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2.5 text-sm font-semibold transition-colors hover:bg-accent',
        tone
      )}
    >
      {icon}
      {/* Se lee en voz alta cuando cambia (buscando → al día); sin espacio, solo el ícono */}
      <span aria-live="polite" className="hidden @min-[60rem]/header:inline">
        {text}
      </span>
    </button>
  )
}
