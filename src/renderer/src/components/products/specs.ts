/** Datos para la etiqueta de laptop / PC (todos opcionales) */
export interface SpecsForm {
  shortName: string
  cpu: string
  ram: string
  storage: string
  os: string
}

export const NO_SPECS: SpecsForm = { shortName: '', cpu: '', ram: '', storage: '', os: '' }

/** Solo esos datos, con lo vacío en '' */
export function specsOf(p: { [K in keyof SpecsForm]: string | null }): SpecsForm {
  return {
    shortName: p.shortName ?? '',
    cpu: p.cpu ?? '',
    ram: p.ram ?? '',
    storage: p.storage ?? '',
    os: p.os ?? ''
  }
}
