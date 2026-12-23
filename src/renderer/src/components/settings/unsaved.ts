import { createContext } from 'react'

/** Cada formulario avisa si tiene cambios sin guardar, para preguntar antes de salir. */
export const UnsavedContext = createContext<(dirty: boolean) => void>(() => undefined)
