import type { Part, Product } from '@/types'

export type ProductStatus = 'in_progress' | 'for_sale' | 'sold' | 'scrapped'

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  in_progress: 'En proceso',
  for_sale: 'En venta',
  sold: 'Vendido',
  scrapped: 'En partes'
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** Lo que costó todo: compra de todas las unidades + refacciones. */
export function totalCost(p: Product): number {
  return p.purchasePrice * p.originalQuantity + p.partsCost
}

export function soldUnits(p: Product): number {
  return (p.sales ?? []).reduce((acc, s) => acc + s.quantity, 0)
}

function revenue(p: Product): number {
  return (p.sales ?? []).reduce((acc, s) => acc + s.unitPrice * s.quantity, 0)
}

/** Ya hay algo que medir (vendió algo o mandó algo a partes). */
export function hasResult(p: Product): boolean {
  return (p.sales ?? []).length > 0 || p.partsQuantity > 0
}

/**
 * Ganancia hasta hoy: lo vendido, menos lo que costaron esas unidades, menos lo que
 * se perdió en partes, menos las refacciones.
 */
export function profit(p: Product, extraSale?: { quantity: number; unitPrice: number }): number {
  const units = soldUnits(p) + (extraSale?.quantity ?? 0)
  const income = revenue(p) + (extraSale ? extraSale.quantity * extraSale.unitPrice : 0)
  return income - units * p.purchasePrice - p.partsQuantity * p.purchasePrice - p.partsCost
}

/** Partes de este producto que siguen en el inventario. */
export function returnableParts(p: Product): Part[] {
  return (p.parts ?? []).filter(
    (x) => x.origin === 'from_product' && x.status === 'available' && x.quantity > 0
  )
}

/** Cuántas unidades se pueden "Regresar de partes". */
export function returnableUnits(p: Product): number {
  return Math.min(p.partsQuantity, returnableParts(p).length)
}

/** "Quedan 2 de 3 · 1 vendido · 1 en partes" (sin "Quedan" si es una sola unidad). */
export function stockLine(p: Product): string {
  const sold = soldUnits(p)
  const parts: string[] = []
  if (p.originalQuantity > 1) parts.push(`Quedan ${p.quantity} de ${p.originalQuantity}`)
  if (sold > 0) parts.push(`${plural(sold, 'vendido', 'vendidos')}`)
  if (p.partsQuantity > 0) parts.push(`${p.partsQuantity} en partes`)
  return parts.join(' · ')
}

/** Las notas sin las líneas automáticas "A partes: …" (esas ya se ven en Partes). */
export function cleanNotes(p: Product): string {
  return (p.notes ?? '')
    .split('\n')
    .filter((line) => !/^A partes:/.test(line.trim()))
    .join('\n')
    .trim()
}

/** Hoy como "2026-12-22" para un <input type="date">. */
export function todayInput(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** "+$350.00" / "-$120.00" */
export function signedMoney(n: number): string {
  const abs = Math.abs(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
  return `${n < 0 ? '-' : '+'}${abs}`
}
