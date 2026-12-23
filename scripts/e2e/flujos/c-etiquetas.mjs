// Sección "Etiquetas" (F3): precio, laptop desde Mis productos, hotspot, ID a mano y texto libre;
// vista previa, imprimir (a un PDF: no hay impresora), últimas 5 y "Guardar en el producto".
//   d=$(mktemp -d) && CHENTEL_E2E_PICK_PRINT=$d/impresa.pdf npm run e2e -- scripts/e2e/flujos/c-etiquetas.mjs
import fs from 'node:fs'
import path from 'node:path'

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const PDF = process.env.CHENTEL_E2E_PICK_PRINT
  if (!PDF)
    throw new Error('Falta CHENTEL_E2E_PICK_PRINT (sin él se abriría el diálogo de imprimir)')
  const SHOTS = path.dirname(PDF)

  const click = async (text, scope = 'body') => {
    const r = await js(`(() => {
      const root = [...document.querySelectorAll(${JSON.stringify(scope)})].pop()
      const b = [...(root?.querySelectorAll('button, a, [role="option"]') ?? [])]
        .find(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      if (!b) return 'NO ENCONTRADO'
      b.click(); return 'clic'
    })()`)
    if (r !== 'clic') throw new Error(`No se pudo dar clic en "${text}" (${scope}): ${r}`)
    await sleep(300)
  }
  const kind = (name) => click(name, '[role="radiogroup"][aria-label="Tipo de etiqueta"]')
  const value = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).value`)
  const text = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.innerText ?? ''`)
  const PREVIEW = 'img[alt="Vista previa de la etiqueta"]'
  /** Espera la vista previa ya dibujada (sin atenuar) y la guarda como imagen */
  const preview = async (name) => {
    await sleep(350)
    await waitFor(
      `(() => { const i = document.querySelector('${PREVIEW}'); return !!i && !i.className.includes('opacity-50') })()`,
      'vista previa ' + name
    )
    const src = await js(`document.querySelector('${PREVIEW}').src`)
    fs.writeFileSync(
      path.join(SHOTS, `etiqueta-${name}.png`),
      Buffer.from(src.split(',')[1], 'base64')
    )
  }
  const recent = async () => (await api('GET', '/labels')).data
  const print = async (n) => {
    fs.rmSync(PDF, { force: true })
    await click('Imprimir', '[aria-label="Imprimir"]')
    for (let i = 0; i < 50 && !fs.existsSync(PDF); i++) await sleep(100)
    check(fs.existsSync(PDF), 'se mandó a imprimir')
    const pages = (fs.readFileSync(PDF, 'latin1').match(/\/Type\s*\/Page\b/g) ?? []).length
    check(pages === n, `salen ${n} etiqueta(s) (salieron ${pages})`)
    await sleep(500)
  }

  await sleep(1500)
  await js(`localStorage.removeItem('chentel-label-kind')`)

  // 1. F3 abre Etiquetas; sin precio no se puede imprimir
  await key('F3')
  await waitFor(`!!document.querySelector('#l-price')`, 'F3 abre Etiquetas en Precio')
  check((await text('h1')) === 'Etiquetas', 'el encabezado dice "Etiquetas"')
  check(
    (await text('[aria-label="Imprimir"]')).includes('Escribe el precio para ver la etiqueta'),
    'dice qué falta en lugar de la vista previa'
  )
  check(
    await js(
      `[...document.querySelectorAll('[aria-label="Imprimir"] button')].find(b => b.textContent.includes('Imprimir')).disabled`
    ),
    'sin precio, "Imprimir" está apagado'
  )
  await type('#l-price', '350')
  await preview('precio')
  await shot('et1-precio')
  await js(`document.querySelector('button[aria-label="Más copias"]').click()`)
  await js(`document.querySelector('button[aria-label="Más copias"]').click()`)
  await print(3)
  check((await recent())[0].label.price === 350, 'el precio quedó en "Últimas etiquetas"')

  // 2. Laptop desde Mis productos: propone lo que dice la descripción
  const created = await api('POST', '/products', {
    description: 'Laptop HP Pavilion 15 i5 11va gen, 8 GB RAM 256 GB SSD Windows 11',
    purchasePrice: 3000,
    expectedPrice: 6500,
    status: 'for_sale'
  })
  check(created.status === 201, 'producto de prueba creado')
  const id = created.data.id
  await js(`localStorage.setItem('chentel-products-tab', 'for_sale'); location.hash = '#/products'`)
  const ROW = `[...document.querySelectorAll('table[aria-label="Productos"] tbody tr')].find(tr => tr.innerText.includes('Laptop HP Pavilion 15'))`
  await waitFor(`!!(${ROW})`, 'renglón del producto')
  const overlap = () =>
    js(`(() => {
      const td = (${ROW}).lastElementChild
      return td.querySelector('button').getBoundingClientRect().left < td.getBoundingClientRect().left
    })()`)
  await shot('et2-productos')
  check(!(await overlap()), 'los botones no se enciman con "Ganancia"')
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1024,
    height: 768,
    deviceScaleFactor: 1,
    mobile: false
  })
  await sleep(500)
  await shot('et2-productos-chica')
  check(!(await overlap()), 'tampoco en una ventana chica')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await sleep(500)
  await js(
    `[...(${ROW}).querySelectorAll('button')].find(b => b.textContent.includes('Etiqueta')).click()`
  )
  await waitFor(
    `document.querySelector('#l-model')?.value === 'HP Pavilion 15'`,
    'abre la de laptop'
  )
  check((await value('#l-cpu')) === 'Intel Core i5 11va gen', 'propone el procesador, con marca')
  check((await value('#l-ram')) === '8 GB', 'propone la RAM')
  check((await value('#l-storage')) === '256 GB', 'propone el SSD')
  check((await value('#l-os')) === 'Windows 11', 'propone el sistema')
  check((await value('#l-lprice')) === '6500', 'trae el precio de venta')
  await preview('laptop')
  await shot('et3-laptop')

  // 3. Guardar en el producto se ofrece, no se obliga
  const offer = await text('[aria-label^="Datos de la etiqueta"]')
  check(
    offer.includes('modelo, procesador, RAM, SSD y sistema') &&
      !offer.includes('precio de venta ('),
    'ofrece guardar los datos (el precio no, porque es el mismo)'
  )
  await print(1).catch(async () => {
    // Las copias se quedaron en 3 de la etiqueta anterior
    throw new Error('las copias no regresaron a 1 al abrir otra etiqueta')
  })
  check((await api('GET', `/products/${id}`)).data.cpu === null, 'imprimir no cambió el producto')
  await click('Guardar en el producto')
  await waitFor(`!document.body.innerText.includes('guarda también en Mis productos')`, 'se guardó')
  const p = (await api('GET', `/products/${id}`)).data
  check(
    p.shortName === 'HP Pavilion 15' && p.ram === '8 GB' && p.expectedPrice === 6500,
    'el producto tiene los datos'
  )

  // Esos datos también se ven y se cambian en "Editar" (la parte opcional se abre sola si los tiene)
  await js(`location.hash = '#/products'`)
  await waitFor(`!!(${ROW})`, 'renglón del producto')
  await js(
    `[...(${ROW}).querySelectorAll('button')].find(b => b.textContent.includes('Editar')).click()`
  )
  await waitFor(
    `document.querySelector('#sp-ram')?.value === '8 GB'`,
    'Editar muestra los datos de la etiqueta'
  )
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1366,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false
  })
  await sleep(400)
  await shot('et3b-editar')
  check(
    await js(`(() => {
      const d = document.querySelector('[role="dialog"]')
      const b = [...d.querySelectorAll('button')].find(b => b.textContent.includes('Guardar cambios')).getBoundingClientRect()
      const foot = d.querySelector('[data-slot="dialog-footer"]').getBoundingClientRect()
      const box = d.getBoundingClientRect()
      return box.top >= 0 && b.bottom <= innerHeight && Math.abs(box.bottom - foot.bottom) < 3
    })()`),
    'en una ventana bajita, Editar cabe y su botón se ve'
  )
  await cdp('Emulation.clearDeviceMetricsOverride')
  await type('#sp-cpu', ' vPro')
  await click('Guardar cambios', '[role="dialog"]')
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Editar')
  const edited = (await api('GET', `/products/${id}`)).data
  check(
    edited.cpu === 'Intel Core i5 11va gen vPro' && edited.ram === '8 GB',
    'Editar cambia solo ese dato'
  )
  await key('F3')
  await waitFor(
    `!!document.querySelector('[aria-label="Tipo de etiqueta"]')`,
    'de regreso en Etiquetas'
  )

  // 4. Hotspot, con la contraseña a la vista en la lista
  await kind('Hotspot')
  await type('#l-number', '0000001003')
  await type('#l-network', 'RED_PRUEBA_4G')
  await type('#l-password', 'aB1l0O9x')
  await preview('hotspot')
  await shot('et4-hotspot')
  await print(1)
  const list = await text('[aria-labelledby="recent-labels"]')
  check(
    list.includes('000 000 1003') && list.includes('Clave: aB1l0O9x'),
    'la lista muestra número y contraseña'
  )

  // 5. ID a mano: solo el número, y completo. No crea nota
  const notes = async () => (await api('GET', '/service-notes/counts')).data
  const before = JSON.stringify(await notes())
  await kind('ID')
  await type('#l-code', '1012')
  await preview('id-solo')
  await type('#l-phone', '0000001003')
  await type('#l-client', 'Cliente de Prueba')
  await type('#l-device', 'Laptop HP')
  await type('#l-defect', 'No enciende')
  await preview('id')
  await shot('et5-id')
  await print(1)
  check(JSON.stringify(await notes()) === before, 'no creó ninguna nota')

  // 5b. Si el ID es de una nota, sugiere sus datos en el mismo campo (sin botones nuevos)
  const person = (
    await api('POST', '/clients', { name: 'Ángel Etiqueta Prueba', phone: '0000009001' })
  ).data
  const newNote = async (items) => {
    const r = await api('POST', '/service-notes', {
      clientId: person.id,
      sendWhatsApp: false,
      items
    })
    if (r.status !== 201) throw new Error('No se pudo crear la nota de prueba')
    return r.data.ticketNumber
  }
  const single = await newNote([
    { deviceType: 'Laptop', brand: 'HP', model: '15', defect: 'No carga' }
  ])
  const pair = await newNote([
    { deviceType: 'TV / Television', brand: 'LG', defect: 'Sin imagen' },
    { deviceType: 'Consola', brand: 'Xbox', defect: 'No lee discos' }
  ])
  const setId = async (code) => {
    await js(`(() => { const i = document.querySelector('#l-code'); i.focus(); i.select() })()`)
    await cdp('Input.insertText', { text: code })
    await sleep(600)
  }
  const suggested = () =>
    js(
      `[...document.querySelectorAll('[role="option"]')].map(o => o.innerText.replace(/\\n/g, ' | '))`
    )
  const fields = async () =>
    Promise.all(['#l-code', '#l-client', '#l-phone', '#l-device', '#l-defect'].map(value))
  await click('Limpiar')
  await setId(single.replace('ID-', ''))
  await shot('et5b-id-sugerido')
  const rows = await suggested()
  check(
    rows.length === 1 && rows[0].includes(single) && rows[0].includes('Ángel Etiqueta Prueba'),
    'al escribir el ID de una nota, sugiere sus datos ahí mismo'
  )
  check((await value('#l-client')) === '', 'pero no los pone solo')
  await key('Enter')
  await sleep(300)
  check(
    (await fields()).join('|') ===
      `${single}|Ángel Etiqueta Prueba|000 000 9001|Laptop HP 15|No carga`,
    'con Enter se llenan'
  )
  await preview('id-de-nota')
  await shot('et5b-id-lleno')
  await setId(pair.toLowerCase())
  check((await suggested()).length === 2, 'si la nota tiene dos aparatos, sugiere los dos')
  check(
    (await fields()).slice(1).join('') === '',
    'y los datos de la anterior se quitaron: no se mezclan'
  )
  await js(`document.querySelectorAll('[role="option"]')[1].click()`)
  await sleep(300)
  check(
    (await fields()).slice(0, 4).join('|') ===
      `${pair}-B|Ángel Etiqueta Prueba|000 000 9001|Consola Xbox`,
    'con un clic se llena el segundo'
  )
  await setId('98765')
  check(
    (await suggested()).length === 0 &&
      (await js(`document.body.innerText`)).includes('No hay ninguna nota con ese ID'),
    'si no hay nota con ese ID, lo dice y se escribe a mano'
  )
  await setId('CARGADOR 3')
  check(
    !(await js(`document.body.innerText`)).includes('No hay ninguna nota con ese ID'),
    'un texto que no es un ID no se busca'
  )

  // 6. Texto libre: Ctrl+Enter imprime
  await kind('Texto libre')
  await type('#l-text', 'NO TOCAR')
  await preview('texto-corto')
  await type('#l-text', '\nApartado para el lunes, falta la pieza')
  await preview('texto')
  fs.rmSync(PDF, { force: true })
  await key('Enter', 2)
  for (let i = 0; i < 50 && !fs.existsSync(PDF); i++) await sleep(100)
  check(fs.existsSync(PDF), 'Ctrl+Enter imprime')
  await sleep(500)

  // 7. Últimas 5: imprimir otra no la repite; "Cambiar algo" la pasa a los campos
  check(
    (await recent()).map((s) => s.label.kind).join() === 'text,id,hotspot,laptop,price',
    'quedaron las 5'
  )
  await js(
    `document.querySelectorAll('[aria-labelledby="recent-labels"] li')[2].querySelector('button').click()`
  )
  await waitFor(
    `document.querySelector('[aria-labelledby="recent-labels"] li').innerText.includes('RED_PRUEBA_4G')`,
    'la reimpresa pasa a ser la primera'
  )
  check((await recent()).length === 5, 'y no se repite')
  await click('Cambiar algo', '[aria-labelledby="recent-labels"] li:nth-child(1)')
  await waitFor(
    `document.querySelector('#l-password')?.value === 'aB1l0O9x'`,
    '"Cambiar algo" la pone en los campos'
  )
  await shot('et6-ultimas')
  await js(
    `document.querySelector('[aria-labelledby="recent-labels"] li button[title="Quitar de la lista"]').click()`
  )
  await waitFor(
    `document.querySelectorAll('[aria-labelledby="recent-labels"] li').length === 4`,
    'se quitó de la lista'
  )

  // 8. Casos largos
  await kind('Hotspot')
  await click('Limpiar')
  await type('#l-network', 'NOMBRE_DE_RED_MUY_LARGO_12345678')
  await type('#l-password', 'contrasena-larguisima-de-prueba-1234567890')
  await preview('hotspot-largo')
  await kind('Laptop')
  await click('Limpiar')
  await type('#l-model', 'Lenovo IdeaPad Gaming 3 15ACH6')
  await type('#l-cpu', 'AMD Ryzen 7 5800H')
  await type('#l-ram', '16')
  await type('#l-storage', '1')
  await type('#l-lprice', '18500')
  await preview('laptop-largo')
  await click('Limpiar')
  await type('#l-ram', '8')
  await type('#l-storage', '256')
  await preview('laptop-sin-precio')
  await kind('Precio')
  await click('Limpiar')
  await type('#l-price', '12999.50')
  await preview('precio-largo')
}
