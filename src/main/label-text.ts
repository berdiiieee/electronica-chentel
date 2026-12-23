import type { LabelData } from '../../server/src/lib/label-data'

/** Cómo se escribe cada dato en las etiquetas de la sección "Etiquetas" (sin Electron). */

/** "$6,500" · "$350.50" (centavos solo si hay) */
export function labelPrice(n: number): string {
  const digits = Number.isInteger(n) ? 0 : 2
  return (
    '$' +
    n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  )
}

/** "8" → "8 GB RAM" · "8 gb" → "8 gb RAM" · "8 GB DDR4" se queda igual */
export function ramText(v: string): string {
  const text = /^\d+$/.test(v) ? `${v} GB` : v
  return /ram|ddr/i.test(text) ? text : `${text} RAM`
}

/** "256" → "256 GB SSD" · "1" → "1 TB SSD" · "500 GB HDD" se queda igual */
export function storageText(v: string): string {
  const text = /^\d+$/.test(v) ? (Number(v) <= 8 ? `${v} TB` : `${v} GB`) : v
  return /ssd|hdd|nvme|emmc|disco|m\.2/i.test(text) ? text : `${text} SSD`
}

/** Los renglones de detalles de la laptop, de arriba a abajo */
export function laptopLines(l: Extract<LabelData, { kind: 'laptop' }>): string[] {
  const memory = [l.ram && ramText(l.ram), l.storage && storageText(l.storage)].filter(Boolean)
  return [l.cpu, memory.join(' · '), l.os].filter((v): v is string => !!v)
}

/** Nombre para el PDF y para el aviso, sin datos delicados (nunca la contraseña) */
export function labelTitle(label: LabelData): string {
  switch (label.kind) {
    case 'price':
      return `Precio ${labelPrice(label.price ?? 0)}`
    case 'laptop':
      return `Laptop ${label.model ?? ''}`.trim()
    case 'hotspot':
      return `Hotspot ${label.number ?? label.network ?? ''}`.trim()
    case 'id':
      return `Etiqueta ${label.code}`
    case 'text':
      return 'Etiqueta de texto'
  }
}
