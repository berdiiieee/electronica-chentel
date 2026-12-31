// Desplegables con muchas coincidencias (decisión del usuario, 23 dic 2026: "hay que tener
// previsto este tipo de cosas para todos los dropdowns"): elegir cliente cuando hay muchos con
// el mismo nombre, y las listas de sugerencias (marca, falla, accesorios, procesador, opciones).
//   npm run e2e -- scripts/e2e/flujos/c-listas-largas.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

const CLIENT = '#client-name'
const DEVICE = 'input[aria-label="Tipo de aparato"]'

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const size = (width, height) =>
    cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false
    })
  const newNote = async () => {
    await js(`location.hash = '#/'`)
    await sleep(300)
    // Si había una nota a medias, pregunta antes de salir
    await js(
      `[...document.querySelectorAll('[role="alertdialog"] button, [role="dialog"] button')].find(b => b.textContent.includes('salir sin guardar'))?.click()`
    )
    await sleep(300)
    await js(`location.hash = '#/notes/new'`)
    await waitFor(`!!document.querySelector('${CLIENT}')`, 'Nueva nota')
  }
  const options = () =>
    js(
      `[...document.querySelectorAll('[role="option"]')].map(o => o.innerText.split('\\n')[0].trim())`
    )
  /** Escribe en un campo borrando lo que tenía */
  const retype = async (selector, text) => {
    await js(
      `(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select() })()`
    )
    await cdp('Input.insertText', { text })
  }
  /** La opción marcada, y si se ve completa dentro de su lista y de la ventana */
  const marked = () =>
    js(`(() => {
      const o = document.querySelector('[role="option"][aria-selected="true"]')
      if (!o) return null
      const r = o.getBoundingClientRect()
      const box = (o.closest('[role="presentation"]') ?? o).getBoundingClientRect()
      return {
        text: o.innerText.split('\\n')[0].trim(),
        seen: r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.bottom <= innerHeight
      }
    })()`)
  /** Dónde quedó la lista abierta y si cabe en la ventana (o en el diálogo) */
  const popup = () =>
    js(`(() => {
      const list = document.querySelector('[role="listbox"]')
      if (!list) return null
      const r = list.parentElement.getBoundingClientRect()
      const field = list.parentElement.parentElement.querySelector('input').getBoundingClientRect()
      return {
        fits: r.top >= 0 && r.bottom <= innerHeight,
        above: r.bottom <= field.top,
        text: list.parentElement.innerText,
        rows: list.querySelectorAll('[role="option"]').length
      }
    })()`)

  await sleep(1200)
  await size(1366, 700)

  // Datos inventados: 28 clientes con "ángel" en el nombre y 24 marcas de TV
  const first = ['Ángel', 'José Ángel', 'Ángeles', 'Evangelina']
  const last = ['Arroyo', 'Barrera', 'Cano', 'Duarte', 'Escobedo', 'Fuentes', 'Galindo']
  const ids = []
  for (let i = 0; i < 28; i++) {
    const r = await api('POST', '/clients', {
      name: `${first[i % 4]} ${last[i % 7]}`,
      phone: String(20000 + i).padStart(10, '0')
    })
    if (r.status !== 201) throw new Error('No se pudo crear el cliente de prueba')
    ids.push(r.data.id)
  }
  const tech = (await api('GET', '/technicians')).data[0]
  const brands = ['Sony', 'Hisense', 'Samsung', 'Philips', 'Sharp', 'Panasonic']
  for (let i = 0; i < 24; i++) {
    const r = await api('POST', '/service-notes', {
      clientId: ids[i < 7 ? 0 : 1 + (i % 9)],
      receivedById: tech?.id,
      sendWhatsApp: false,
      items: [{ deviceType: 'TV / Television', brand: `${brands[i % 6]} ${32 + i}`, defect: 'X' }]
    })
    if (r.status !== 201) throw new Error('No se pudo crear la nota de prueba')
  }

  // 1. Cliente: los que se llaman así van primero, dice cuántos son y qué hacer si no está
  await newNote()
  await type(CLIENT, 'angel')
  await waitFor(`document.body.innerText.includes('28 clientes con “angel”')`, 'cuántos hay')
  await shot('listas-1-cliente')
  const found = await options()
  check(
    found.slice(0, 7).every((n) => n.startsWith('Ángel ')),
    'primero los que se llaman Ángel (antes salían las Evangelinas)'
  )
  check(found.at(-1).startsWith('Evangelina'), 'los que solo traen esas letras, al final')
  /** El elemento está en la ventana y no tiene nada encima */
  const seen = (find) =>
    js(`(() => {
      const el = ${find}
      const r = el.getBoundingClientRect()
      return [r.top + 3, r.bottom - 3].every(y =>
        el.contains(document.elementFromPoint(r.left + r.width / 2, y)))
    })()`)
  const reachable = () =>
    seen(`[...document.querySelectorAll('p')].find(p => p.textContent.startsWith('¿No está?'))`)
  check(await reachable(), 'qué hacer si no está en la lista se ve sin bajar la pantalla')
  for (let i = 0; i < 9; i++) await key('ArrowDown')
  await sleep(150)
  check((await marked())?.seen, 'al bajar con las flechas, el marcado siempre se ve')
  await retype(CLIENT, 'cano angel')
  await waitFor(`document.querySelectorAll('[role="option"]').length === 4`, 'solo los Cano')
  await waitFor(`!document.body.innerText.includes('clientes con “')`, 'ya sin el aviso')
  check(true, 'con el apellido (en cualquier orden) quedan pocos y ya no hace falta el aviso')
  check((await marked()) === null, 'ninguno sale marcado: Enter no elige a uno que se llama igual')
  await retype(CLIENT, 'angel 20004')
  await waitFor(`document.querySelectorAll('[role="option"]').length === 1`, 'nombre y teléfono')
  check((await options())[0] === 'Ángel Escobedo', 'nombre y parte del teléfono: uno solo')
  await size(1100, 650)
  await retype(CLIENT, 'angel')
  await waitFor(`document.body.innerText.includes('28 clientes con “angel”')`, 'otra vez todos')
  await shot('listas-1-cliente-chica')
  check(await reachable(), 'también en la ventana más chica')
  const font = await js(`document.documentElement.dataset.fontSize ?? null`)
  await js(`document.documentElement.dataset.fontSize = 'xlarge'`)
  await retype(CLIENT, 'ange')
  await waitFor(`document.body.innerText.includes('clientes con “ange”')`, 'con letra grande')
  await sleep(200)
  await shot('listas-1-cliente-letra-grande')
  check(await reachable(), 'y con la letra más grande')
  const cancel = `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancelar')`
  check(!(await seen(cancel)), 'mientras se busca, la lista sale encima de la barra de abajo')
  await js(`document.activeElement.blur()`)
  await sleep(100)
  check(await seen(cancel), 'al salir del campo, la barra vuelve a quedar encima')
  await js(
    font === null
      ? `delete document.documentElement.dataset.fontSize`
      : `document.documentElement.dataset.fontSize = ${JSON.stringify(font)}`
  )
  await size(1366, 700)

  // 2. "Ya tiene equipos aquí": con muchos no se pierde ninguno
  await retype(CLIENT, 'angel arroyo')
  await waitFor(`document.querySelectorAll('[role="option"]').length === 4`, 'los Arroyo')
  await key('ArrowDown')
  await key('Enter')
  await waitFor(`document.body.innerText.includes('Ya tiene 7 equipos aquí')`, 'ya tiene equipos')
  check(
    await js(`document.body.innerText.includes('Ver los 7 en su ficha')`),
    'enseña 5 y dice cómo ver los demás'
  )

  // 3. Marca: lo que empieza así va primero, dice cuántas hay y la marcada se ve
  await type(DEVICE, 'tele')
  await sleep(300)
  await key('Enter')
  await sleep(700)
  const BRAND = 'input[id$="-brand"]'
  check(
    await js(`document.activeElement === document.querySelector('${BRAND}')`),
    'Enter pasa a Marca'
  )
  await cdp('Input.insertText', { text: 's' })
  await sleep(300)
  await shot('listas-2-marca')
  const starts = (await options()).findIndex((b) => !/^s/i.test(b))
  check(starts >= 12, 'con "s" salen antes Samsung, Sony y Sharp que Hisense o Panasonic')
  let list = await popup()
  check(/\d+ opciones\. Escribe más letras/.test(list.text), 'dice cuántas hay')
  check(list.fits, 'la lista cabe en la ventana')
  for (let i = 0; i < 14; i++) await key('ArrowDown')
  await sleep(150)
  check((await marked()).seen, 'con las flechas, la lista se mueve con la marcada')
  // Clic en el aviso (o en la barra de scroll) no cierra la lista
  const hint = await js(`(() => {
    const p = [...document.querySelectorAll('p')].find(p => /opciones\\./.test(p.textContent)).getBoundingClientRect()
    return { x: p.left + 20, y: p.top + p.height / 2 }
  })()`)
  for (const t of ['mousePressed', 'mouseReleased'])
    await cdp('Input.dispatchMouseEvent', { type: t, ...hint, button: 'left', clickCount: 1 })
  await sleep(150)
  check(!!(await popup()), 'un clic en la lista que no elige nada no la cierra')
  await retype(BRAND, 'son')
  await sleep(300)
  await key('ArrowDown')
  await key('Enter')
  await sleep(500)
  check(
    (await js(`document.querySelector('${BRAND}').value`)).startsWith('Sony'),
    'elige con Enter'
  )

  // 4. Falla: al llegar con Enter, el campo no queda detrás de "Guardar nota"
  const visible = await js(`(() => {
    const f = document.activeElement
    const r = f.getBoundingClientRect()
    const at = document.elementFromPoint(r.left + 30, r.top + r.height / 2)
    return f.id.endsWith('-defect') && f === at
  })()`)
  check(visible, 'el campo de la falla queda a la vista')
  await cdp('Input.insertText', { text: 'no' })
  await sleep(300)
  check((await popup()).fits, 'y su lista también')
  await shot('listas-3-falla')
  await key('Escape')

  // 5. Sin espacio abajo, la lista sale arriba del campo
  const ACC = 'input[aria-label="Lo que dejó con el aparato"]'
  await js(`(() => {
    const main = document.querySelector('main')
    const i = document.querySelector('${ACC}')
    main.scrollTop += i.getBoundingClientRect().bottom - innerHeight + 130
    i.focus({ preventScroll: true })
  })()`)
  await sleep(400)
  list = await popup()
  await shot('listas-4-arriba')
  check(list.above && list.fits, 'sin espacio abajo, la lista sale arriba y completa')

  // 6. En una ventana (Editar producto), Esc cierra solo la lista
  await api('POST', '/products', {
    description: 'Laptop para listas',
    purchasePrice: 100,
    status: 'for_sale'
  })
  await key('Escape')
  await newNote()
  await js(`localStorage.setItem('chentel-products-tab', 'for_sale'); location.hash = '#/products'`)
  const ROW = `[...document.querySelectorAll('tbody tr')].find(tr => tr.innerText.includes('Laptop para listas'))`
  await waitFor(`!!(${ROW})`, 'el producto')
  await js(
    `[...(${ROW}).querySelectorAll('button')].find(b => b.textContent.includes('Editar')).click()`
  )
  await waitFor(`!!document.querySelector('[role="dialog"]')`, 'Editar')
  await js(
    `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes('Datos para la etiqueta')).click()`
  )
  await sleep(200)
  await type('#sp-cpu', 'core')
  await sleep(300)
  await shot('listas-5-procesador')
  check(
    (await options()).join() === 'Intel Core i3,Intel Core i5,Intel Core i7',
    'el procesador se sugiere con su marca'
  )
  check((await popup()).fits, 'la lista se ve dentro de la ventana')
  await key('Escape')
  await sleep(300)
  check(!(await popup()), 'Esc cierra la lista')
  check(
    (await js(`document.querySelector('#sp-cpu')?.value`)) === 'core',
    'pero no la ventana: lo escrito sigue ahí'
  )
  await key('Escape')
  await waitFor(
    `document.body.innerText.includes('¿Cerrar y perder lo escrito?')`,
    'el segundo Esc pregunta antes de cerrar'
  )
  await js(
    `[...document.querySelectorAll('[role="dialog"]:not(:has(#sp-cpu)) button')].find((b) => b.innerText === 'Cerrar').click()`
  )
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'y al decir que sí, la cierra')

  // 7. Configuración: "Buscar una opción" usa la misma lista
  await js(`location.hash = '#/settings'`)
  const OPTION = 'input[aria-label="Buscar una opción"]'
  await waitFor(`!!document.querySelector('${OPTION}')`, 'Configuración')
  await type(OPTION, 'a')
  await sleep(300)
  list = await popup()
  await shot('listas-6-opciones')
  check(list.rows > 7 && /opciones\. Escribe más/.test(list.text), 'enseña todas y dice cuántas')
  await retype(OPTION, 'letra')
  await sleep(300)
  await key('Enter')
  await waitFor(`!!document.querySelector('.option-found')`, 'Enter lleva a la opción')
  check((await js(`document.querySelector('${OPTION}').value`)) === '', 'y el buscador se limpia')
}
