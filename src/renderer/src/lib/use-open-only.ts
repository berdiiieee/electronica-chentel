import { useEffect, useRef } from 'react'

/**
 * Enter en un buscador: abre el resultado si solo hay uno. Si los resultados todavía vienen en
 * camino, se queda pendiente: quien teclea "1012" y Enter de corrido no tiene que repetirlo.
 */
export function useOpenOnly(
  text: string,
  /** Lo que se ve ya es de lo que está escrito */
  ready: boolean,
  /** Qué abre, o undefined si no hay uno solo */
  open: (() => void) | undefined
): () => void {
  const waiting = useRef(false)

  // Siguió escribiendo: el Enter era para lo de antes
  useEffect(() => {
    waiting.current = false
  }, [text])
  useEffect(() => {
    if (!ready || !waiting.current) return
    waiting.current = false
    open?.()
  })

  return () => {
    if (ready) open?.()
    else waiting.current = true
  }
}
