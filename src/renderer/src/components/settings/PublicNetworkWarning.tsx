import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { RotateCw, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Profile = { name: string; category: string }

/**
 * En la PC principal: si Windows tiene la red como "Pública", su firewall no deja
 * que la otra PC se conecte (la regla del instalador es solo para redes privadas).
 * Explica cómo cambiarla a "Privada" con pasos de Windows 11 (y 10).
 */
export function PublicNetworkWarning(): ReactElement | null {
  const [publicOnes, setPublicOnes] = useState<Profile[]>([])
  const [checking, setChecking] = useState(false)

  const check = useCallback(async () => {
    setChecking(true)
    try {
      const list = await window.chentel.getNetworkProfiles()
      setPublicOnes((list ?? []).filter((p) => p.category === 'Public'))
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => void check(), 0)
    return () => clearTimeout(t)
  }, [check])

  if (publicOnes.length === 0) return null
  const names = publicOnes.map((p) => `“${p.name}”`).join(' y ')

  return (
    <div role="alert" className="mb-1 rounded-lg border border-[#9d5d00]/25 bg-[#fff4ce] px-4 py-3">
      <p className="flex items-start gap-2 text-base font-semibold">
        <ShieldAlert className="mt-0.5 size-6 shrink-0 text-warning" aria-hidden />
        Windows tiene la red {names} como “Pública”: así la otra PC no se puede conectar a esta.
        Cámbiala a “Privada”:
      </p>
      <ol className="mt-2 ml-8 list-decimal space-y-1 text-base">
        <li>
          Abre <strong>Inicio → Configuración → Red e Internet</strong>.
        </li>
        <li>
          Entra a <strong>Ethernet</strong> (con cable) o <strong>Wi-Fi</strong> y elige la red{' '}
          {names}.
        </li>
        <li>
          En <strong>Tipo de perfil de red</strong>, marca <strong>Red privada</strong>.
        </li>
      </ol>
      <p className="mt-2 ml-8 text-sm text-muted-foreground">
        En Windows 10: Configuración → Red e Internet → Estado → Propiedades → Privada.
      </p>
      <div className="mt-3 ml-8">
        <Button variant="outline" onClick={() => void check()} disabled={checking}>
          <RotateCw aria-hidden className={checking ? 'animate-spin' : undefined} /> Ya la cambié,
          revisar de nuevo
        </Button>
      </div>
    </div>
  )
}
