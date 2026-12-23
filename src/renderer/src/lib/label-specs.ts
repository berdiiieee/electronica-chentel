/**
 * Datos de una laptop o PC sacados de cómo se escribió el producto ("Laptop HP Pavilion i5,
 * 8 GB"), para proponerlos en la etiqueta. Solo son sugerencias: se ven en los campos y se
 * corrigen antes de imprimir. Lo que no está escrito se queda vacío; nunca se inventa.
 */
export interface Specs {
  shortName: string
  cpu: string
  ram: string
  storage: string
  os: string
}

const CPU: RegExp[] = [
  /\b(?:intel\s+)?core\s+ultra\s+\d(?:\s+\d{3}[a-z]{0,2})?\b/i,
  /\b(?:intel\s+)?(?:core\s+)?i[3579](?:[-\s]?\d{4,5}(?:g\d|[a-z]{0,2}))?\b(?:\s+(?:de\s+)?\d{1,2}\s?(?:va|na|ma|ra|da|ta|a|ª|th)?\s+gen(?:eraci[oó]n)?\b)?/i,
  /\b(?:amd\s+)?ryzen\s*\d(?:\s+\d{4}[a-z]{0,2})?\b/i,
  /\b(?:intel\s+)?(?:celeron|pentium|xeon)(?:\s+[a-z]?\d{4}[a-z]?)?\b/i,
  /\b(?:amd\s+)?athlon\b/i
]
const APPLE_CPU = /\bm[1-5](?:\s+(?:pro|max))?\b/i
const OS: RegExp[] = [
  /\b(?:windows|win)\s*(?:7|8(?:\.1)?|10|11)(?:\s+(?:pro|home))?\b/i,
  /\bw(?:10|11)\b/i,
  /\bmac\s?os(?:\s+[a-z]+)?\b/i,
  /\bchrome\s?os\b/i,
  /\b(?:linux|ubuntu)\b/i
]
const AMOUNT = /\b(\d{1,4})\s*(gb|tb)\b/gi
const RAM_WORD = 'ram|ddr\\d'
const DISK_WORD = 'ssd|hdd|nvme|emmc|disco(?:\\s+duro)?'
const BEFORE = new RegExp(`\\b(${RAM_WORD}|${DISK_WORD})\\s*(?:de\\s+)?$`, 'i')
const AFTER = new RegExp(`^\\s*(?:de\\s+)?(${RAM_WORD}|${DISK_WORD})\\b`, 'i')
const isRam = (word: string): boolean => new RegExp(`^(?:${RAM_WORD})$`, 'i').test(word)

const MAX_NAME = 28

/**
 * Siempre con su marca, como en las sugerencias: "i5 11va gen" → "Intel Core i5 11va gen",
 * "ryzen 5 5600h" → "AMD Ryzen 5 5600H".
 */
function cpuName(text: string): string {
  if (!text) return ''
  const name = text
    .replace(/^(?:intel|amd)\s+/i, '')
    .replace(/^core\s+ultra\b/i, 'Core Ultra')
    .replace(/^(?:core\s+)?i(?=[3579])/i, 'Core i')
    .replace(/^ryzen\s*/i, 'Ryzen ')
    .replace(
      /^(?:celeron|pentium|xeon|athlon|m(?=\d))/i,
      (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()
    )
    // Las letras del modelo van en mayúscula ("5600h", "1135g7", "n4020"); "11va gen" no
    .replace(/\b(?:[a-z]\d{4}[a-z]?|\d{3,5}(?:g\d|[a-z]{1,2}))\b/gi, (m) => m.toUpperCase())
  const brand = /^m\d/i.test(name) ? 'Apple' : /^(?:ryzen|athlon)/i.test(name) ? 'AMD' : 'Intel'
  return `${brand} ${name}`
}

function osName(text: string): string {
  const m = /^(?:windows|win|w)\s*(\d+(?:\.1)?)(?:\s+(pro|home))?$/i.exec(text)
  if (!m) return text
  const edition = m[2] ? ` ${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()}` : ''
  return `Windows ${m[1]}${edition}`
}

/** Corta en una palabra completa */
function shorten(text: string): string {
  if (text.length <= MAX_NAME) return text
  const cut = text.slice(0, MAX_NAME + 1)
  const space = cut.lastIndexOf(' ')
  return (space > 8 ? cut.slice(0, space) : text.slice(0, MAX_NAME)).trim()
}

export function specsFromText(description: string): Specs {
  const out: Specs = { shortName: '', cpu: '', ram: '', storage: '', os: '' }
  // Lo que ya se entendió se cambia por "|": así no estorba y separa lo que queda
  let rest = description.replace(/\s+/g, ' ').trim()
  const take = (patterns: RegExp[]): string => {
    for (const p of patterns) {
      const m = p.exec(rest)
      if (!m) continue
      rest = `${rest.slice(0, m.index)}|${rest.slice(m.index + m[0].length)}`
      return m[0].trim()
    }
    return ''
  }

  out.cpu = cpuName(take(/\b(?:macbook|imac|mac)\b/i.test(rest) ? [...CPU, APPLE_CPU] : CPU))
  out.os = osName(take(OS))

  // De izquierda a derecha, y cada palabra cuenta para una sola cantidad: así se entienden
  // igual "8 GB RAM 256 GB SSD" y "RAM 8 GB SSD 256 GB"
  const cuts: Array<[number, number]> = []
  let used = 0
  for (const m of rest.matchAll(AMOUNT)) {
    let start = m.index
    let end = m.index + m[0].length
    const n = Number(m[1])
    const tb = m[2].toLowerCase() === 'tb'
    const amount = `${n} ${m[2].toUpperCase()}`
    const before = BEFORE.exec(rest.slice(used, start))
    const after = before ? null : AFTER.exec(rest.slice(end))
    const word = before?.[1] ?? after?.[1] ?? ''
    if (before) start = used + before.index
    if (after) end += after[0].length
    const ram = word ? isRam(word) : !tb && n <= 64
    // Una cantidad rara sin palabra ("100 GB") no se adivina
    if (!word && !ram && !tb && n < 120) continue
    if (ram && !out.ram) out.ram = amount
    else if (!ram && !out.storage)
      out.storage = /hdd|disco/i.test(word)
        ? `${amount} HDD`
        : /nvme|emmc/i.test(word)
          ? `${amount} ${word}`
          : amount
    else continue
    cuts.push([start, end])
    used = end
  }
  for (const [a, b] of cuts.reverse()) rest = `${rest.slice(0, a)}|${rest.slice(b)}`

  const name = rest
    .replace(/[|,;·/()]+/g, ' ')
    .replace(/\s+[-–]\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(?:\s(?:con|de|y|a|en|-|–|\+))+\s*$/i, '')
    .trim()
  out.shortName = shorten(name.replace(/^(?:laptop|lap|notebook)\s+(?=\S)/i, ''))
  return out
}

const COMPUTER =
  /\b(?:laptop|lap|notebook|pc|cpu|computadora|compu|macbook|imac|mac\s?mini|chromebook|all\s?in\s?one|gabinete)\b/i
/** "Cargador para laptop" no es una laptop */
const ACCESSORY =
  /^(?:cargador|eliminador|adaptador|bater[ií]a|pila|pantalla|display|teclado|funda|mochila|disco|memoria|base|cable|bisagras?|mouse|control|ventilador|tarjeta|fuente|bocinas?)\b/i

/** Si el producto es una computadora (y conviene la etiqueta con detalles) */
export function looksLikeComputer(p: {
  description: string
  cpu?: string | null
  ram?: string | null
  storage?: string | null
  os?: string | null
}): boolean {
  if (p.cpu || p.ram || p.storage || p.os) return true
  const text = p.description.trim()
  if (ACCESSORY.test(text)) return false
  return COMPUTER.test(text) || CPU.some((r) => r.test(text))
}
