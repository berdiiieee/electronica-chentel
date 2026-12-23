import { useEffect, useRef, useState } from 'react'
import type { LabelDraft } from './labels'

/**
 * Imagen de cómo va a salir la etiqueta, mientras se escribe. Dibuja una a la vez: si se
 * sigue escribiendo, al terminar dibuja nada más la última.
 */
export function useLabelPreview(label: LabelDraft | null): {
  img: string | null
  drawing: boolean
  failed: boolean
} {
  const key = label ? JSON.stringify(label) : ''
  const [drawn, setDrawn] = useState<{ key: string; img: string | null }>({ key: '', img: null })
  const wanted = useRef(key)
  const busy = useRef(false)

  useEffect(() => {
    wanted.current = key
    if (!key) return
    const draw = async (): Promise<void> => {
      // La que está en curso sigue con la última al terminar
      if (busy.current) return
      busy.current = true
      try {
        for (;;) {
          const current = wanted.current
          if (!current) break
          const img = await window.chentel
            .customLabelPreview(JSON.parse(current) as LabelDraft)
            .catch(() => null)
          if (current !== wanted.current) continue
          setDrawn({ key: current, img })
          break
        }
      } finally {
        busy.current = false
      }
    }
    const timer = setTimeout(() => void draw(), 200)
    return () => clearTimeout(timer)
  }, [key])

  // Al salir de la pantalla ya no hace falta dibujar
  useEffect(
    () => () => {
      wanted.current = ''
    },
    []
  )

  const current = !!key && drawn.key === key
  return {
    // La anterior se queda (atenuada) mientras sale la nueva, para que no parpadee
    img: key ? drawn.img : null,
    drawing: !!key && !current,
    failed: current && !drawn.img
  }
}
