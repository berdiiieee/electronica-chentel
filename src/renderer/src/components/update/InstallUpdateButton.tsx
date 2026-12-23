import { useState, type ReactElement } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/hooks/use-confirm'
import { toast } from '@/hooks/use-toast'

/**
 * "Reiniciar y actualizar": confirma, cierra el programa en orden y corre el
 * instalador. Nunca se hace solo (podría ser a media atención en el mostrador).
 */
export function InstallUpdateButton({
  version,
  isPrincipal,
  size = 'default'
}: Readonly<{ version: string; isPrincipal: boolean; size?: 'default' | 'lg' }>): ReactElement {
  const [confirmDialog, confirm] = useConfirm()
  const [busy, setBusy] = useState(false)

  async function install(): Promise<void> {
    const ok = await confirm({
      title: `¿Instalar la versión ${version} ahora?`,
      description:
        'El programa se cierra, se instala la versión nueva y se abre solo en uno o dos minutos. Si Windows pregunta si permites cambios, dale “Sí”.' +
        (isPrincipal ? ' Mientras tanto, la otra PC se queda esperando y se reconecta sola.' : ''),
      confirmLabel: 'Reiniciar y actualizar'
    })
    if (!ok) return
    setBusy(true)
    const r = await window.chentel.installUpdate()
    if (!r.ok) {
      setBusy(false)
      toast({ title: 'No se pudo instalar', description: r.error, variant: 'destructive' })
    }
  }

  return (
    <>
      <Button size={size} onClick={() => void install()} disabled={busy}>
        <RefreshCw aria-hidden className={busy ? 'animate-spin' : undefined} />
        {busy ? 'Instalando…' : 'Reiniciar y actualizar'}
      </Button>
      {confirmDialog}
    </>
  )
}
