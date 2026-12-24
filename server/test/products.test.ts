import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer, type TestServer } from './helpers'

type Part = {
  id: string
  name: string
  quantity: number
  origin: string
  status: string
  sourceProductId: string | null
}
type Product = {
  id: string
  description: string
  purchasePrice: number
  quantity: number
  originalQuantity: number
  partsQuantity: number
  partsCost: number
  status: string
  workDone: string | null
  notes: string | null
  soldAt: string | null
  salePrice: number | null
  sales: { quantity: number; unitPrice: number; soldAt: string }[]
  parts: Part[]
}
type Err = { error: string }

let t: TestServer

async function newProduct(body: Record<string, unknown> = {}): Promise<Product> {
  const r = await t.req<Product>('POST', '/api/products', {
    description: 'Laptop HP Pavilion',
    purchasePrice: 800,
    ...body
  })
  expect(r.status).toBe(201)
  return r.data
}

async function partsOf(productId: string): Promise<Part[]> {
  const r = await t.req<Part[]>('GET', '/api/parts')
  return r.data.filter((p) => p.sourceProductId === productId)
}

beforeAll(async () => {
  t = await startTestServer()
})
afterAll(async () => {
  await t.close()
})

describe('Productos: validación (errores en español)', () => {
  it('pide descripción y costo, y valida la cantidad', async () => {
    const noDesc = await t.req<Err>('POST', '/api/products', { purchasePrice: 10 })
    expect(noDesc.status).toBe(400)
    expect(noDesc.data.error).toBe('Escribe qué es el producto')

    const noPrice = await t.req<Err>('POST', '/api/products', { description: 'Tele' })
    expect(noPrice.status).toBe(400)
    expect(noPrice.data.error).toBe('Escribe cuánto te costó')

    const badQty = await t.req<Err>('POST', '/api/products', {
      description: 'Tele',
      purchasePrice: 10,
      quantity: 'tres'
    })
    expect(badQty.status).toBe(400)
    expect(badQty.data.error).toMatch(/cantidad/)

    const badMoney = await t.req<Err>('POST', '/api/products', {
      description: 'Tele',
      purchasePrice: 'mucho'
    })
    expect(badMoney.status).toBe(400)
    expect(badMoney.data.error).toBe('El monto debe ser un número válido')
  })

  it('el costo del lote se reparte entre las unidades', async () => {
    const p = await newProduct({ purchasePrice: undefined, totalPrice: '3,000', quantity: '4' })
    expect(p.quantity).toBe(4)
    expect(p.originalQuantity).toBe(4)
    expect(p.purchasePrice).toBe(750)
    expect(p.status).toBe('in_progress')
  })
})

describe('Productos: "Editar" no revive un producto (auditoría del 19 dic)', () => {
  it('corregir la descripción de uno vendido no cambia cantidad, estado ni partes', async () => {
    const p = await newProduct({ quantity: 2 })
    await t.req('POST', `/api/products/${p.id}/to-parts`, { units: 1, reason: 'No prende' })
    const sold = await t.req<Product>('POST', `/api/products/${p.id}/sell`, {
      quantity: 1,
      unitPrice: 1500
    })
    expect(sold.data.status).toBe('sold')
    expect(sold.data.quantity).toBe(0)
    expect(await partsOf(p.id)).toHaveLength(1)

    const r = await t.req<Product>('PUT', `/api/products/${p.id}`, {
      description: 'Laptop HP Pavilion 15'
    })
    expect(r.status).toBe(200)
    expect(r.data.description).toBe('Laptop HP Pavilion 15')
    expect(r.data.quantity).toBe(0)
    expect(r.data.status).toBe('sold')
    expect(r.data.partsQuantity).toBe(1)
    expect(await partsOf(p.id)).toHaveLength(1)
  })

  it('corregir uno mandado a partes tampoco lo regresa', async () => {
    const p = await newProduct()
    await t.req('POST', `/api/products/${p.id}/to-parts`, { units: 1 })
    const r = await t.req<Product>('PUT', `/api/products/${p.id}`, {
      description: 'Laptop Dell',
      notes: 'De la subasta'
    })
    expect(r.data.status).toBe('scrapped')
    expect(r.data.quantity).toBe(0)
    expect(await partsOf(p.id)).toHaveLength(1)
    // La búsqueda usa la descripción nueva
    const found = await t.req<Product[]>('GET', '/api/products?q=dell')
    expect(found.data.map((x) => x.id)).toContain(p.id)
    // Las palabras van en cualquier orden, también las de sus notas
    const words = await t.req<Product[]>('GET', '/api/products?q=subasta%20dell')
    expect(words.data.map((x) => x.id)).toEqual([p.id])
    expect((await t.req<Product[]>('GET', '/api/products?q=dell%20zzz')).data).toEqual([])
  })

  it('la cantidad y "Vendido" no se cambian con Editar', async () => {
    const p = await newProduct()
    const qty = await t.req<Err>('PUT', `/api/products/${p.id}`, { quantity: 5 })
    expect(qty.status).toBe(400)
    expect(qty.data.error).toMatch(/Vender, Mandar a partes o Regresar de partes/)

    const sold = await t.req<Err>('PUT', `/api/products/${p.id}`, { status: 'sold' })
    expect(sold.status).toBe(400)
    expect(sold.data.error).toMatch(/usa sus botones/)

    const ready = await t.req<Product>('PUT', `/api/products/${p.id}`, { status: 'for_sale' })
    expect(ready.data.status).toBe('for_sale')
    expect(ready.data.quantity).toBe(1)
  })

  it('uno vendido no se puede regresar a "En venta" con Editar', async () => {
    const p = await newProduct()
    await t.req('POST', `/api/products/${p.id}/sell`, { unitPrice: 1000 })
    const r = await t.req<Err>('PUT', `/api/products/${p.id}`, { status: 'for_sale' })
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('Este producto ya se vendió')
  })

  it('solo cambia lo que se manda (no borra precios ni notas)', async () => {
    const p = await newProduct({ expectedPrice: 1500, minPrice: 1200 })
    await t.req('PUT', `/api/products/${p.id}`, { notes: 'Tiene detalle en la tapa' })
    const r = await t.req<Product & { expectedPrice: number; minPrice: number }>(
      'PUT',
      `/api/products/${p.id}`,
      { workDone: 'Limpieza' }
    )
    expect(r.data.expectedPrice).toBe(1500)
    expect(r.data.minPrice).toBe(1200)
    expect(r.data.notes).toBe('Tiene detalle en la tapa')
    expect(r.data.workDone).toBe('Limpieza')
  })
})

describe('Productos: vender', () => {
  it('vende por partes, con fecha, y no deja vender de más', async () => {
    const p = await newProduct({ quantity: 3, status: 'for_sale' })
    const one = await t.req<Product>('POST', `/api/products/${p.id}/sell`, {
      quantity: 1,
      unitPrice: '1,200',
      soldAt: '2026-12-20'
    })
    expect(one.status).toBe(200)
    expect(one.data.quantity).toBe(2)
    expect(one.data.status).toBe('for_sale')
    expect(one.data.sales).toHaveLength(1)
    expect(one.data.sales[0].unitPrice).toBe(1200)
    expect(new Date(one.data.sales[0].soldAt).getDate()).toBe(20)

    const tooMany = await t.req<Err>('POST', `/api/products/${p.id}/sell`, {
      quantity: 3,
      unitPrice: 1000
    })
    expect(tooMany.status).toBe(400)
    expect(tooMany.data.error).toBe('Solo te quedan 2 unidades')

    const noPrice = await t.req<Err>('POST', `/api/products/${p.id}/sell`, { quantity: 1 })
    expect(noPrice.data.error).toBe('Escribe en cuánto lo vendiste')

    const future = await t.req<Err>('POST', `/api/products/${p.id}/sell`, {
      unitPrice: 10,
      soldAt: '2099-01-01'
    })
    expect(future.data.error).toBe('La fecha de venta no puede ser futura')

    const rest = await t.req<Product>('POST', `/api/products/${p.id}/sell`, {
      quantity: 2,
      unitPrice: 1100
    })
    expect(rest.data.quantity).toBe(0)
    expect(rest.data.status).toBe('sold')
    expect(rest.data.soldAt).not.toBeNull()

    const again = await t.req<Err>('POST', `/api/products/${p.id}/sell`, { unitPrice: 10 })
    expect(again.data.error).toBe('Este producto ya no tiene unidades para vender')
  })
})

describe('Productos: mandar a partes y regresar de partes', () => {
  it('cada unidad a partes es una parte; al regresar una, sale del inventario', async () => {
    const p = await newProduct({ description: 'Control Xbox', quantity: 3, purchasePrice: 200 })
    const sent = await t.req<{ product: Product }>('POST', `/api/products/${p.id}/to-parts`, {
      units: 2,
      reason: 'Drift',
      takenNote: 'gatillo'
    })
    expect(sent.status).toBe(200)
    expect(sent.data.product.quantity).toBe(1)
    expect(sent.data.product.partsQuantity).toBe(2)
    expect(sent.data.product.status).toBe('in_progress')
    expect(sent.data.product.notes).toBe('A partes: Drift | Se tomó gatillo para otra')
    const parts = await partsOf(p.id)
    expect(parts).toHaveLength(2)
    expect(parts.every((x) => x.origin === 'from_product' && x.name === 'Control Xbox')).toBe(true)

    const back = await t.req<Product>('POST', `/api/products/${p.id}/from-parts`, {
      units: 1,
      workDone: 'Cambié joystick',
      extraPartsCost: 50
    })
    expect(back.status).toBe(200)
    expect(back.data.quantity).toBe(2)
    expect(back.data.partsQuantity).toBe(1)
    expect(back.data.status).toBe('for_sale')
    expect(back.data.workDone).toBe('Cambié joystick')
    expect(back.data.partsCost).toBe(50)
    expect(await partsOf(p.id)).toHaveLength(1)

    const tooMany = await t.req<Err>('POST', `/api/products/${p.id}/from-parts`, { units: 2 })
    expect(tooMany.status).toBe(400)
    expect(tooMany.data.error).toBe('Solo puedes regresar 1 unidad')
  })

  it('no regresa unidades cuyas partes ya se usaron', async () => {
    const p = await newProduct({ description: 'Tablet' })
    await t.req('POST', `/api/products/${p.id}/to-parts`, { units: 1 })
    const [part] = await partsOf(p.id)
    const used = await t.req<Part>('POST', `/api/parts/${part.id}/use`, {})
    expect(used.data.quantity).toBe(0)
    expect(used.data.status).toBe('out_of_stock')

    const r = await t.req<Err>('POST', `/api/products/${p.id}/from-parts`, { units: 1 })
    expect(r.status).toBe(400)
    expect(r.data.error).toMatch(/ya se usaron/)
  })

  it('no manda a partes más de lo que hay', async () => {
    const p = await newProduct()
    const r = await t.req<Err>('POST', `/api/products/${p.id}/to-parts`, { units: 2 })
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('Solo te queda 1 unidad')
  })

  it('al mandar un producto a la Papelera sus partes se quedan', async () => {
    const p = await newProduct({ description: 'Bocina JBL' })
    await t.req('POST', `/api/products/${p.id}/to-parts`, { units: 1 })
    await t.req('DELETE', `/api/products/${p.id}`)
    const parts = await partsOf(p.id)
    expect(parts).toHaveLength(1)
  })
})

describe('Partes', () => {
  it('valida en español, y "Usé 1" la agota al llegar a 0', async () => {
    const noName = await t.req<Err>('POST', '/api/parts', { quantity: 1 })
    expect(noName.status).toBe(400)
    expect(noName.data.error).toBe('Escribe el nombre de la parte')

    const zero = await t.req<Err>('POST', '/api/parts', { name: 'Fusible', quantity: 0 })
    expect(zero.data.error).toBe('La cantidad debe ser un número entero mayor a 0')

    const r = await t.req<Part>('POST', '/api/parts', {
      name: 'Capacitor 1000uF',
      quantity: '2',
      purchasePrice: '12.50'
    })
    expect(r.status).toBe(201)
    expect(r.data.origin).toBe('purchased')
    expect(r.data.status).toBe('available')

    const one = await t.req<Part>('POST', `/api/parts/${r.data.id}/use`, { quantity: 1 })
    expect(one.data.quantity).toBe(1)
    const tooMany = await t.req<Err>('POST', `/api/parts/${r.data.id}/use`, { quantity: 2 })
    expect(tooMany.data.error).toBe('Solo queda 1 pieza')
    const last = await t.req<Part>('POST', `/api/parts/${r.data.id}/use`, {})
    expect(last.data.status).toBe('out_of_stock')
    const empty = await t.req<Err>('POST', `/api/parts/${r.data.id}/use`, {})
    expect(empty.data.error).toBe('Esta parte ya está agotada')

    // Volver a tener piezas la deja disponible
    const refill = await t.req<Part>('PUT', `/api/parts/${r.data.id}`, { quantity: 5 })
    expect(refill.data.status).toBe('available')
    expect(refill.data.quantity).toBe(5)
    const none = await t.req<Part>('PUT', `/api/parts/${r.data.id}`, { quantity: 0 })
    expect(none.data.status).toBe('out_of_stock')
  })

  it('una parte que salió de un producto no cambia de nombre', async () => {
    const p = await newProduct({ description: 'Celular Moto G' })
    await t.req('POST', `/api/products/${p.id}/to-parts`, { units: 1 })
    const [part] = await partsOf(p.id)
    const r = await t.req<Err>('PUT', `/api/parts/${part.id}`, { name: 'Otra cosa' })
    expect(r.status).toBe(400)
    expect(r.data.error).toMatch(/salió de un producto/)
  })
})
