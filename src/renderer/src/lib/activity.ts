import { useSyncExternalStore } from 'react'

/**
 * Lo que el programa está haciendo ahora ("Guardando…", "Cargando…", "Imprimiendo…"),
 * para decirlo siempre en pantalla (barra de actividad arriba). Cada petición se anota
 * al empezar y se borra al terminar; se muestra la más reciente.
 */
interface Task {
  id: number
  label: string
}

let tasks: Task[] = []
let nextId = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

/** Anota una tarea; la función que regresa la quita (se puede llamar más de una vez). */
export function startActivity(label: string): () => void {
  const id = ++nextId
  tasks = [...tasks, { id, label }]
  emit()
  let done = false
  return () => {
    if (done) return
    done = true
    tasks = tasks.filter((t) => t.id !== id)
    emit()
  }
}

/** Corre algo largo (imprimir, respaldar) avisando en la barra de actividad. */
export async function withActivity<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const end = startActivity(label)
  try {
    return await fn()
  } finally {
    end()
  }
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Texto de lo que se está haciendo (lo más reciente), o null si nada. */
const current = (): string | null => tasks.at(-1)?.label ?? null

export function useActivity(): string | null {
  return useSyncExternalStore(subscribe, current)
}
