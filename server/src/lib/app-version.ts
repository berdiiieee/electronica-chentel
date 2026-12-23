/**
 * Versiones del programa entre las dos PCs (lo usa main; aquí para probarlo con vitest).
 * La secundaria solo trabaja con una principal de la misma versión y el mismo
 * esquema; si no, hay que saber cuál de las dos se actualiza.
 */
export interface VersionInfo {
  version: string
  schema: string
}

/** 'behind': esta PC va atrás (se actualiza esta). 'ahead': la principal va atrás. */
export type VersionGap = 'behind' | 'ahead' | 'unknown'

function parse(v: string): { nums: number[]; pre: string } | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?$/.exec(v.trim())
  if (!m) return null
  return { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? '' }
}

/**
 * Compara "1.2.3" con "1.10.0" (también con "v" al inicio). Una versión de prueba
 * ("1.2.0-beta.1") va antes que la final ("1.2.0"). Devuelve null si alguna no se entiende.
 */
export function compareVersions(a: string, b: string): number | null {
  const pa = parse(a)
  const pb = parse(b)
  if (!pa || !pb) return null
  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] < pb.nums[i] ? -1 : 1
  }
  if (pa.pre === pb.pre) return 0
  if (!pa.pre) return 1
  if (!pb.pre) return -1
  return pa.pre < pb.pre ? -1 : 1
}

/**
 * ¿Esta PC (secundaria) va atrás o adelante de la principal? Una principal sin
 * versión en /health ('anterior') es de antes de que existiera la comparación:
 * va atrás. Si la versión es igual, decide el esquema (las migraciones se
 * nombran con fecha, así que la mayor es la más nueva).
 */
export function versionGap(local: VersionInfo, principal: VersionInfo): VersionGap {
  if (principal.version === 'anterior') return 'ahead'
  const byVersion = compareVersions(local.version, principal.version)
  if (byVersion === null) return 'unknown'
  if (byVersion !== 0) return byVersion < 0 ? 'behind' : 'ahead'
  if (local.schema === principal.schema) return 'unknown'
  return local.schema < principal.schema ? 'behind' : 'ahead'
}
