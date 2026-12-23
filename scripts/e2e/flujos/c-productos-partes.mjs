// Fase C: Productos (pestañas, Vender, Mandar a partes, "Editar no revive", Regresar de partes)
// y Partes (agrupadas, "Usé…" con cantidad, Deshacer, Agotadas). Datos solo por la app; no manda WhatsApp.
//   npm run e2e -- scripts/e2e/flujos/c-productos-partes.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor }) => {
  /** Clic en un botón por su texto, dentro de `scope` */
  const click = async (text, scope = 'body') => {
    const r = await js(`(() => {
      const root = [...document.querySelectorAll(${JSON.stringify(scope)})].pop()
      const els = [...(root?.querySelectorAll('button, a, [role="menuitem"]') ?? [])]
        .filter(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      if (!els.length) return 'NO ENCONTRADO'
      els[0].click(); return 'clic'
    })()`)
    if (r !== 'clic') throw new Error(`No se pudo dar clic en "${text}" (${scope}): ${r}`)
    await sleep(400)
  }
  /** El renglón (tr) del producto con esa descripción */
  const ROW = (desc) =>
    `[...document.querySelectorAll('table[aria-label="Productos"] tbody tr')].find(tr => tr.querySelector('td').textContent.startsWith(${JSON.stringify(desc)}))`
  const clickInRow = async (desc, text) => {
    const r = await js(`(() => {
      const li = ${ROW(desc)}
      if (!li) return 'SIN RENGLÓN'
      const b = [...li.querySelectorAll('button')].find(b => b.textContent.includes(${JSON.stringify(text)}))
      if (!b) return 'SIN BOTÓN'
      b.click(); return 'clic'
    })()`)
    if (r !== 'clic') throw new Error(`"${text}" en "${desc}": ${r}`)
    await sleep(400)
  }
  /** Abre el menú "Más" del renglón (Radix abre con teclado) y elige una opción */
  const menuInRow = async (desc, option) => {
    await js(
      `[...(${ROW(desc)}).querySelectorAll('button')].find(b => b.textContent.includes('Más')).focus()`
    )
    await key('Enter')
    await waitFor(`!!document.querySelector('[role="menu"]')`, 'menú Más')
    await click(option, '[role="menu"]')
  }
  const product = async (id) => (await api('GET', `/products/${id}`)).data
  const partsOf = async (id) =>
    (await api('GET', '/parts')).data.filter((p) => p.sourceProductId === id)

  await sleep(2000)
  const desc = 'Laptop Prueba E2E'
  const created = await api('POST', '/products', {
    description: desc,
    quantity: 2,
    purchasePrice: 800,
    expectedPrice: 1500,
    minPrice: 1200,
    status: 'for_sale'
  })
  check(created.status === 201, 'producto de prueba creado (2 unidades, en venta)')
  const id = created.data.id

  // 1. Pestañas y renglón con botones visibles
  await js(`localStorage.removeItem('chentel-products-tab'); location.hash = '#/products'`)
  await waitFor(`!!(${ROW(desc)})`, 'renglón del producto')
  const tabs = await js(`document.querySelector('[role="tablist"]').innerText`)
  check(
    ['En proceso', 'En venta', 'Vendidos', 'A partes'].every((t) => tabs.includes(t)),
    'pestañas En proceso · En venta · Vendidos · A partes'
  )
  check(
    await js(`(${ROW(desc)}).innerText.includes('Quedan 2 de 2')`),
    'el renglón dice "Quedan 2 de 2"'
  )
  await shot('cp1-en-venta')

  // 2. Vender 1 con el diálogo (precio sugerido = precio de venta)
  await clickInRow(desc, 'Vender')
  await waitFor(`!!document.querySelector('#sell-price')`, 'diálogo Vender')
  check(
    (await js(`document.querySelector('#sell-price').value`)) === '1500',
    'el precio viene del precio de venta'
  )
  check(
    await js(`document.querySelector('[role="dialog"]').innerText.includes('+$700.00')`),
    'muestra la ganancia (+$700.00)'
  )
  await shot('cp2-vender')
  await click('Guardar venta', '[role="dialog"]')
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Vender')
  let p = await product(id)
  check(p.quantity === 1 && p.sales.length === 1, 'vendió 1: queda 1')

  // 3. Mandar la otra a partes → pasa a "A partes"
  await menuInRow(desc, 'Mandar a partes')
  await waitFor(`!!document.querySelector('#tp-reason')`, 'diálogo Mandar a partes')
  await type('#tp-reason', 'No prende')
  await click('Mandar a partes', '[role="dialog"]')
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Mandar a partes')
  p = await product(id)
  check(p.status === 'scrapped' && p.quantity === 0, 'quedó "En partes" con 0')
  check((await partsOf(id)).length === 1, 'apareció 1 parte de este producto')

  // 4. Editar la descripción NO lo revive (el bug de la auditoría)
  await click('A partes', '[role="tablist"]')
  await waitFor(`!!(${ROW(desc)})`, 'renglón en A partes')
  await clickInRow(desc, 'Editar')
  await waitFor(`!!document.querySelector('#p-desc')`, 'diálogo Editar')
  await js(`document.querySelector('#p-desc').select()`)
  await type('#p-desc', desc + ' 15')
  await click('Guardar cambios', '[role="dialog"]')
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Editar')
  p = await product(id)
  check(p.description === desc + ' 15', 'se guardó la descripción nueva')
  check(
    p.status === 'scrapped' && p.quantity === 0 && p.partsQuantity === 1,
    'sigue en partes, con 0 en existencia'
  )
  check((await partsOf(id)).length === 1, 'la parte sigue en el inventario')

  // 5. Regresar de partes → En venta
  await waitFor(`!!(${ROW(desc + ' 15')})`, 'renglón con el nombre nuevo')
  await clickInRow(desc + ' 15', 'Regresar de partes')
  await waitFor(`!!document.querySelector('#fp-work')`, 'diálogo Regresar de partes')
  await type('#fp-work', 'Cambié el cargador')
  await shot('cp3-regresar')
  await click('Regresar a la venta', '[role="dialog"]')
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Regresar')
  p = await product(id)
  check(p.status === 'for_sale' && p.quantity === 1, 'regresó a "En venta" con 1')
  check((await partsOf(id)).length === 0, 'la parte salió del inventario')
  await click('En venta', '[role="tablist"]')
  await waitFor(`!!(${ROW(desc + ' 15')})`, 'renglón en En venta')
  await shot('cp4-de-vuelta')

  // 6. Partes: nueva, agrupada, "Usé 1" hasta agotarla
  await js(`location.hash = '#/partes'`)
  await waitFor(
    `!!document.querySelector('[aria-label="Existencia de las partes"]')`,
    'pantalla Partes'
  )
  await click('Nueva parte')
  await waitFor(`!!document.querySelector('#np-name')`, 'diálogo Nueva parte')
  await type('#np-name', 'Fusible Prueba E2E')
  await js(`document.querySelector('#np-qty').select()`)
  await type('#np-qty', '2')
  await click('Guardar', '[role="dialog"]')
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Nueva parte')
  // Otra compra con el mismo nombre (con acento distinto) se junta en un solo renglón
  await api('POST', '/parts', { name: 'fusible prueba e2e', quantity: 1 })
  const GROUP = `[...document.querySelectorAll('table[aria-label="Partes"] tr[data-group]')].find(tr => tr.innerText.includes('Fusible Prueba E2E'))`
  await waitFor(`(${GROUP})?.querySelectorAll('td')[1].innerText.trim() === '3'`, 'grupo con 3')
  check(
    await js(
      `[...document.querySelectorAll('table[aria-label="Partes"] tr[data-group]')].filter(tr => /fusible prueba e2e/i.test(tr.innerText)).length === 1`
    ),
    'las dos compras se ven juntas: "Quedan 3"'
  )
  await shot('cp5-partes')
  // "Usé…": las 3 de una vez (salen de las dos compras)
  const useThree = async (shotName) => {
    await js(
      `[...(${GROUP}).querySelectorAll('button')].find(b => b.textContent.includes('Usé')).click()`
    )
    await waitFor(`!!document.querySelector('#use-qty')`, 'diálogo Usé…')
    await js(`document.querySelector('#use-qty').select()`)
    await type('#use-qty', '3')
    if (shotName) await shot(shotName)
    await click('Descontar 3', '[role="dialog"]')
    await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Usé…')
  }
  await useThree('cp5b-use')
  await waitFor(`!(${GROUP})`, 'salió de Disponibles')
  check(
    await js(`document.body.innerText.includes('Usaste 3: Fusible Prueba E2E')`),
    'aviso "Usaste 3"'
  )
  // "Deshacer" en el aviso: regresan las 3
  await click('Deshacer')
  await waitFor(`(${GROUP})?.querySelectorAll('td')[1].innerText.trim() === '3'`, 'Deshacer')
  check(true, '"Deshacer" regresó las 3 piezas')
  await useThree()
  await waitFor(`!(${GROUP})`, 'salió de Disponibles otra vez')
  await click('Agotadas', '[role="tablist"]')
  await waitFor(`(${GROUP})?.innerText.includes('Agotada')`, 'está en Agotadas')
  check(true, '"Usé…" 3 la mandó a Agotadas')
  await shot('cp6-agotadas')
}
