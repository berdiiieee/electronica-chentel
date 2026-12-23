import { execFile } from 'child_process'
import { app } from 'electron'
import log from './logger'
import { parseNetworkProfiles, type NetworkProfile } from '../../server/src/lib/network-profile'

const SCRIPT = [
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  'Get-NetConnectionProfile | ForEach-Object { [pscustomobject]@{ name = $_.Name; category = $_.NetworkCategory.ToString() } } | ConvertTo-Json -Compress'
].join('; ')

/**
 * Redes a las que está conectada esta PC y si son "Públicas" o "Privadas" (solo
 * Windows; null en otros sistemas o si PowerShell no responde). En pruebas e2e sin
 * empacar se finge con CHENTEL_E2E_FAKE_NETWORK=Public.
 */
export function getNetworkProfiles(): Promise<NetworkProfile[] | null> {
  const fake = process.env.CHENTEL_E2E === '1' && !app.isPackaged
  if (fake && process.env.CHENTEL_E2E_FAKE_NETWORK) {
    return Promise.resolve([
      { name: 'Red del local', category: process.env.CHENTEL_E2E_FAKE_NETWORK }
    ])
  }
  if (process.platform !== 'win32') return Promise.resolve(null)
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT],
      { timeout: 10_000, windowsHide: true },
      (err, stdout) => {
        if (err) {
          log.warn(`[red] No se pudo leer el perfil de red: ${err.message}`)
          resolve(null)
          return
        }
        try {
          resolve(parseNetworkProfiles(stdout))
        } catch (e) {
          log.warn(`[red] Perfil de red ilegible: ${e instanceof Error ? e.message : e}`)
          resolve(null)
        }
      }
    )
  })
}
