import { EventEmitter } from 'events'

/**
 * Avisa qué tablas cambiaron, para que las pantallas abiertas (en esta PC o en
 * la otra) se actualicen solas. Junta los cambios de 300 ms en un solo aviso.
 */
const GROUP_MS = 300

class ChangeBus extends EventEmitter {
  private pending = new Set<string>()
  private timer: NodeJS.Timeout | null = null

  notify(entity: string): void {
    this.pending.add(entity)
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      const entities = [...this.pending]
      this.pending.clear()
      this.emit('changes', entities)
    }, GROUP_MS)
    this.timer.unref?.()
  }
}

export const changes = new ChangeBus()
changes.setMaxListeners(50)
