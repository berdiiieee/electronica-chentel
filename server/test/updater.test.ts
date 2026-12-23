import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ autoUpdater: null as unknown, loadError: null as Error | null }))

// Como la app instalada en Windows
vi.mock('electron', () => ({ app: { isPackaged: true, getVersion: () => '1.0.0' } }))
vi.mock('../../src/main/logger', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))
// Igual que el paquete de verdad: `autoUpdater` solo viene dentro de `default`. Pedirlo por
// nombre lo daba vacío y la app instalada (1.0.1 a 1.0.4) nunca buscó versiones.
vi.mock('electron-updater', () => ({
  default: {
    get autoUpdater() {
      if (h.loadError) throw h.loadError
      return h.autoUpdater
    }
  }
}))

import { Updater, type UpdateState } from '../../src/main/updater'

class FakeAutoUpdater extends EventEmitter {
  searches = 0
  /** Lo que "contesta GitHub" */
  answer: () => Promise<unknown> = async () => {
    this.emit('update-not-available', { version: '1.0.0' })
    return { isUpdateAvailable: false }
  }

  async checkForUpdates(): Promise<unknown> {
    this.searches += 1
    this.emit('checking-for-update')
    return this.answer()
  }
}

const platform = process.platform
let fake: FakeAutoUpdater
let updater: Updater
let seen: UpdateState[]

beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(process, 'platform', { value: 'win32' })
  fake = new FakeAutoUpdater()
  h.autoUpdater = fake
  h.loadError = null
  updater = new Updater({ beforeInstall: async () => undefined, onInstallFailed: () => undefined })
  seen = []
  updater.on('state', (s: UpdateState) => seen.push(s))
})

afterEach(() => {
  updater.stop()
  vi.useRealTimers()
  Object.defineProperty(process, 'platform', { value: platform })
})

const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0)

describe('Actualizaciones: la app instalada sí busca versiones nuevas', () => {
  it('busca sola al minuto de abrir y luego cada 4 horas', async () => {
    await updater.start()
    expect(fake.searches).toBe(0)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fake.searches).toBe(1)
    expect(updater.getState()).toMatchObject({ status: 'idle', upToDate: true })
    await vi.advanceTimersByTimeAsync(4 * 60 * 60 * 1000)
    expect(fake.searches).toBe(2)
  })

  it('el botón contesta "buscando" en ese momento y termina diciendo que ya es la más nueva', async () => {
    await updater.start()
    expect(updater.check().status).toBe('checking')
    await settle()
    expect(updater.getState()).toMatchObject({ status: 'idle', upToDate: true })
    expect(updater.getState()).toHaveProperty('lastCheck', expect.any(String))
  })

  it('con una más nueva: baja (con porcentaje) y queda lista', async () => {
    fake.answer = async () => {
      fake.emit('update-available', { version: '1.0.1' })
      fake.emit('download-progress', { percent: 41.7 })
      fake.emit('update-downloaded', { version: '1.0.1' })
      return { isUpdateAvailable: true }
    }
    await updater.start()
    updater.check()
    await settle()
    expect(seen).toContainEqual({ status: 'downloading', version: '1.0.1', percent: 42 })
    expect(updater.getState()).toEqual({ status: 'ready', version: '1.0.1' })
    // Ya está lista: no se vuelve a buscar encima
    expect(updater.check().status).toBe('ready')
    expect(fake.searches).toBe(1)
  })

  it('el paquete de verdad trae autoUpdater dentro de default', () => {
    // En un Node aparte (carga los paquetes igual que Electron): Vitest acomoda los CommonJS y
    // aquí por nombre también "funcionaría". No se lee el valor: eso solo sirve en Electron.
    const script =
      "import('electron-updater').then((m) => console.log(" +
      "!!Object.getOwnPropertyDescriptor(m.default ?? {}, 'autoUpdater')))"
    const out = execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' })
    expect(out.trim()).toBe('true')
  })

  it('mientras busca, otro clic no empieza otra búsqueda', async () => {
    await updater.start()
    updater.check()
    updater.check()
    await settle()
    expect(fake.searches).toBe(1)
  })
})

describe('Actualizaciones: si falla, se ve (nunca callado ni atorado en "Buscando…")', () => {
  it('si el actualizador no carga, se dice al abrir y el botón lo intenta otra vez', async () => {
    h.loadError = new Error('no cargó')
    await updater.start()
    expect(updater.getState()).toMatchObject({ status: 'error', detail: 'no cargó' })
    h.loadError = null
    expect(updater.check().status).toBe('checking')
    await vi.waitFor(() =>
      expect(updater.getState()).toMatchObject({ status: 'idle', upToDate: true })
    )
  })

  it('si la búsqueda truena sin avisar por el evento, también se dice', async () => {
    fake.answer = async () => {
      throw new Error('net::ERR_INTERNET_DISCONNECTED')
    }
    await updater.start()
    updater.check()
    await settle()
    const s = updater.getState()
    expect(s.status === 'error' && s.message).toMatch(/no tiene internet/)
  })

  it('sin internet al abrir: lo intenta solo a los 10 minutos, sin esperar 4 horas', async () => {
    const works = fake.answer
    fake.answer = async () => {
      throw new Error('net::ERR_INTERNET_DISCONNECTED')
    }
    await updater.start()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(updater.getState().status).toBe('error')
    fake.answer = works
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(updater.getState()).toMatchObject({ status: 'idle', upToDate: true })
    // Ya que pudo, regresa a cada 4 horas
    const { searches } = fake
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(fake.searches).toBe(searches)
  })

  it('si electron-updater decide no buscar, no se queda en "Buscando…"', async () => {
    fake.answer = async () => null
    await updater.start()
    updater.check()
    await settle()
    expect(updater.getState().status).toBe('error')
  })

  it('si la bajada falla a la mitad, se dice y se puede volver a buscar', async () => {
    fake.answer = async () => {
      fake.emit('update-available', { version: '1.0.1' })
      const err = new Error('sha512 checksum mismatch')
      fake.emit('error', err)
      return { isUpdateAvailable: true, downloadPromise: Promise.reject(err) }
    }
    await updater.start()
    updater.check()
    await settle()
    const s = updater.getState()
    expect(s.status === 'error' && s.message).toMatch(/incompleta/)
    // Una bajada de 100 MB no se repite sola cada 10 minutos; con el botón, sí
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fake.searches).toBe(1)
    expect(updater.check().status).toBe('checking')
  })
})
