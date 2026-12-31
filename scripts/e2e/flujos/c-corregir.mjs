// Corregir lo que se hizo por error: regresar una entrega (con anticipo y garantía) y una venta, "El
// cliente no quiso", cancelar, garantía sobre garantía y clientes sin teléfono. Nunca se manda nada.
//   E2E_DB=<base sembrada> node scripts/e2e/driver.mjs scripts/e2e/flujos/c-corregir.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor }) => {
  const front = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].at(-1)`
  const click = async (text, scope = 'document.body') => {
    const ok = await js(`(() => {
      const el = [...(${scope}?.querySelectorAll('button, a, [role="menuitem"], [role="radio"], label') ?? [])]
        .find(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      el?.click(); return !!el
    })()`)
    if (!ok) throw new Error(`No se pudo dar clic en "${text}"`)
    await sleep(400)
  }
  /** Abre el menú "Más" número `index` de la pantalla y dice qué opciones trae */
  const more = async (index) => {
    await js(
      `[...document.querySelectorAll('main button, article button, section button')].filter((b, i, all) => b.textContent.trim() === 'Más' && all.indexOf(b) === i).slice(0, ${index} + 1).at(-1).focus()`
    )
    await key('Enter')
    await sleep(300)
    return js(`[...document.querySelectorAll('[role="menuitem"]')].map(e => e.innerText).join('|')`)
  }
  const says = (text) => js(`!!${front}?.innerText.includes(${JSON.stringify(text)})`)
  const see = (text) => waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, text)
  const opened = (text) => waitFor(`${front}?.innerText.includes(${JSON.stringify(text)})`, text)
  const closed = () => waitFor(`!document.querySelector('[role="dialog"]')`, 'se cerró la ventana')
  const load = async (id) => (await api('GET', `/service-notes/${id}`)).data
  const clear = (selector) => js(`document.querySelector('${selector}').select()`)
  const open = async (n) => {
    await js(`location.hash = '#/notes/${n.id}'`)
    await waitFor(
      `[...document.querySelectorAll('h1')].some(h => h.innerText === '${n.ticketNumber}')`,
      n.ticketNumber
    )
    await sleep(400)
  }
  const make = async (item = {}, extra = {}) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        items: [{ deviceType: 'laptop', brand: 'HP', defect: 'No prende', ...item }],
        sendWhatsApp: false,
        ...extra
      })
    ).data

  await sleep(1500)
  const client = (await api('GET', '/clients?q=fernanda')).data[0]

  // 1. Entregar y "Deshacer" en el aviso
  const a = await make({ estimatedCost: 150 }, { deposit: 200 })
  await api('POST', `/service-notes/${a.id}/items/${a.items[0].id}/ready`, { finalCost: 850 })
  await open(a)
  await click('Entregar')
  await opened('Entregar al cliente')
  await click('Entregar', `${front}.querySelector('[data-slot="dialog-footer"]')`)
  await see('Entregado: ' + a.ticketNumber)
  check((await load(a.id)).depositUsedAt !== null, 'al entregar se descuenta el anticipo')
  await see('quedan 30 días')
  check(true, 'recién entregado con 30 días dice "quedan 30 días"')
  await shot('co1-deshacer')
  await click('Deshacer')
  await see('ya no aparece como entregado')
  let n = await load(a.id)
  check(n.items[0].status === 'completed' && !n.items[0].warranty, 'vuelve a listo, sin garantía')
  check(Number(n.items[0].finalCost) === 850, 'conserva el precio')
  check(n.depositUsedAt === null, 'y vuelve el anticipo')

  // 2. "Se entregó por error…" más tarde
  await api('POST', `/service-notes/${a.id}/deliver`, { sendWhatsApp: false })
  await sleep(800)
  check((await more(1)).includes('Se entregó por error'), 'está en el Más del aparato')
  await click('Se entregó por error')
  await opened('no se ha entregado?')
  check(await says('se quita su garantía'), 'dice qué va a pasar')
  await shot('co2-por-error')
  await click('Sí, fue un error', front)
  await closed()
  check((await load(a.id)).status === 'completed', 'queda otra vez como listo')

  // 3. El cliente no quiso: revisión, anticipo que sobra y aviso marcado
  const b = await make({ estimatedCost: 150 }, { deposit: 300 })
  await open(b)
  await shot('co3-botones')
  await click('El cliente no quiso')
  await opened('no quiso reparar')
  check(
    (await js(`document.querySelector('#unrepairable-cost').value`)) === '150',
    'trae la revisión'
  )
  check(await says('le sobran $150.00'), 'dice cuánto se le regresa del anticipo')
  check(await says('sin reparar'), 'el aviso viene marcado')
  await shot('co4-no-quiso')
  await click('No quiso reparar', `${front}.querySelector('[data-slot="dialog-footer"]')`)
  await closed()
  n = await load(b.id)
  check(n.items[0].declined && n.whatsappMessages[0].kind === 'declined', 'se guarda y se avisa')
  check(n.whatsappMessages[0].message.includes('$150.00'), 'el mensaje dice la revisión')
  await waitFor(
    `document.querySelector('article')?.innerText.includes('No quiso reparar')`,
    'la tarjeta lo dice'
  )
  await sleep(400)
  await shot('co5-tarjeta')

  // 4. Cancelar es solo por error, y pregunta por el anticipo
  const c = await make({}, { deposit: 300 })
  await open(c)
  await more(1)
  await click('Cancelar (se hizo por error)')
  await opened('se anotó por error?')
  check(await says('usa “El cliente no quiso”'), 'explica cuándo no usarlo')
  check(await says('si ya se le regresó el anticipo'), 'no deja sin contestar lo del anticipo')
  await click('Sí, ya se le regresó', front)
  await shot('co6-cancelar')
  await click('Sí, fue un error', front)
  await closed()
  await see('se le regresó el')
  check((await load(c.id)).depositReturned, 'queda como regresado')

  // …o se anota después
  const c2 = await make({}, { deposit: 300 })
  await api('PUT', `/service-notes/${c2.id}/items/${c2.items[0].id}`, { status: 'cancelled' })
  await open(c2)
  await more(0)
  await click('Ya se le regresó el anticipo')
  await opened('$300.00')
  await click('Sí, ya se le regresó', front)
  await closed()
  check((await load(c2.id)).depositReturned, 'se puede anotar después')

  // 5. Garantía: nota completa, etiqueta, y vale la de la última entrega
  const d = await make({}, { clientName: 'Su Hijo Pedro' })
  await api('POST', `/service-notes/${d.id}/deliver`, { sendWhatsApp: false, warrantyDays: 30 })
  await open(d)
  await more(1)
  await click('Entrada por garantía')
  await opened('Entrada por garantía')
  check(await says('Su Hijo Pedro'), 'dice a nombre de quién')
  await type('#warranty-defect', 'Otra vez no prende')
  await type('#warranty-accessories', 'Cargador')
  if (await says('quién recibió')) await js(`${front}.querySelector('[role="radio"]').click()`)
  await sleep(200)
  await shot('co7-garantia')
  await click('Crear nota de garantía', front)
  await opened('Imprimir etiqueta')
  await shot('co8-etiqueta')
  const back = (await api('GET', '/service-notes?limit=1')).data.notes[0]
  const w = await load(back.id)
  check(w.clientName === 'Su Hijo Pedro', 'conserva a nombre de quién va')
  check(!!w.receivedBy && w.items[0].accessories === 'Cargador', 'guarda quién recibió y qué dejó')
  check(w.whatsappMessages[0]?.kind === 'received', 'y le avisa que se recibió')
  await js(`${front}.querySelector('[data-slot="dialog-close"]').click()`)
  await closed()
  await sleep(300)
  check(!(await js(`!!document.querySelector('[role="dialog"]')`)), 'la etiqueta no vuelve a salir')

  await open(d)
  check(
    (await more(1)).includes(`Ya está en el taller por garantía: ${w.ticketNumber}`),
    'no deja hacer otra'
  )
  await key('Escape')
  await sleep(300)
  await api('POST', `/service-notes/${w.id}/items/${w.items[0].id}/ready`, {})
  await open(w)
  await click('Entregar')
  await opened('Entregar al cliente')
  check(await says('Esta garantía reemplaza a la de antes'), 'al entregar dice que reemplaza')
  await clear('#deliver-days')
  await type('#deliver-days', '7')
  await shot('co9-reemplaza')
  await click('Entregar', `${front}.querySelector('[data-slot="dialog-footer"]')`)
  await closed()
  await open(d)
  await waitFor(
    `document.querySelector('article').innerText.includes('la de su última entrega (${w.ticketNumber})')`,
    'la nota original enseña la garantía que vale'
  )
  await shot('co10-vigente')

  // 6. Sin teléfono, solo con el teclado hasta la casilla
  await js(`location.hash = '#/notes/new'`)
  await waitFor(`!!document.querySelector('#client-name')`, 'Nueva nota')
  await sleep(500)
  await type('#client-name', 'Doña Lupe Sin Tel')
  await sleep(500)
  await click('No tiene teléfono')
  await sleep(300)
  check(
    await js(`document.body.innerText.includes('Sin teléfono: no se avisa por WhatsApp')`),
    'el interruptor de WhatsApp se apaga solo'
  )
  await shot('co11-sin-telefono')
  const saved = (
    await api('POST', '/service-notes', {
      newClient: { name: 'Doña Lupe Sin Tel' },
      items: [{ deviceType: 'laptop', brand: 'HP', defect: 'No prende' }],
      sendWhatsApp: true
    })
  ).data
  await js(`location.hash = '#/notes'`)
  await sleep(500)
  if (await js(`!!${front}`)) await click('salir sin guardar', front)
  await waitFor(
    `[...document.querySelectorAll('tr')].some(r => r.innerText.includes('Doña Lupe') && r.innerText.includes('Sin teléfono'))`,
    'en la lista sale "Sin teléfono"'
  )
  check(true, 'en la lista sale "Sin teléfono"')
  check(
    await js(
      `[...document.querySelectorAll('tbody tr')].some(r => /No quiso reparar/.test(r.innerText))`
    ),
    'en la lista también dice "No quiso reparar", no "No tiene arreglo"'
  )
  check(
    await js(
      `(() => { const b = document.querySelector('table').parentElement; return b.scrollWidth <= b.clientWidth })()`
    ),
    'la tabla no necesita recorrerse de lado'
  )
  await shot('co12-lista')
  await open(saved)
  await click('Agregar número')
  await opened('¿A qué número se le avisa?')
  await type('#client-phone', '0000009876')
  await sleep(500)
  await click('Guardar', `${front}.querySelector('[data-slot="dialog-footer"]')`)
  await closed()
  check((await load(saved.id)).client.phone === '0000009876', 'el número se le agrega después')

  // 7. Regresar una venta: "Deshacer" y desde Vendidos
  const p = (
    await api('POST', '/products', {
      description: 'Laptop de prueba para vender',
      quantity: 3,
      purchasePrice: 100,
      status: 'for_sale'
    })
  ).data
  await js(`localStorage.setItem('chentel-products-tab', 'for_sale'); location.hash = '#/products'`)
  await see(p.description)
  const row = `[...document.querySelectorAll('tr')].find(r => r.innerText.includes('${p.description}'))`
  await click('Vender', row)
  await opened('Vender')
  await type('#sell-price', '500')
  await click('Guardar venta', front)
  await closed()
  await click(
    'Deshacer',
    `[...document.querySelectorAll('[data-toaster] *')].filter(e => e.innerText?.includes('Vendido:') && e.innerText.includes('Deshacer')).at(-1)`
  )
  await see('Se quitó la venta')
  let q = (await api('GET', `/products/${p.id}`)).data
  check(q.quantity === 3 && q.sales.length === 0, 'Deshacer quita la venta')

  await api('POST', `/products/${p.id}/sell`, { quantity: 1, unitPrice: 400 })
  await api('POST', `/products/${p.id}/sell`, { quantity: 2, unitPrice: 500 })
  await sleep(800)
  await click('Vendidos')
  await js(
    `[...${row}.querySelectorAll('button')].find(b => b.textContent.trim() === 'Más').focus()`
  )
  await key('Enter')
  await sleep(300)
  await click('Regresar a la venta')
  await opened('¿Cuál venta?')
  await click('2 a $500.00', front)
  await clear('#undo-units')
  await type('#undo-units', '1')
  await shot('co13-regresar-venta')
  await click('Regresar a la venta', `${front}.querySelector('[data-slot="dialog-footer"]')`)
  await closed()
  q = (await api('GET', `/products/${p.id}`)).data
  check(q.status === 'for_sale' && q.quantity === 1, 'regresa una y vuelve a "En venta"')
}
