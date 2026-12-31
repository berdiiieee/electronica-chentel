// Clic derecho en una sugerencia → "Quitar de la lista" (pedido del usuario, 23 dic 2026: alguien
// escribió "JVC 60" como marca y debe quedar solo "JVC"). Con "Deshacer", sin tocar las notas que
// ya lo tienen, y en todas las listas que salen de lo que se escribe.
//   npm run e2e -- scripts/e2e/flujos/c-quitar-de-listas.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

const TV = 'TV / Television'
const BRAND = '[id$="-brand"]'
const DEFECT = '[id$="-defect"]'
const DEVICE = 'input[aria-label="Tipo de aparato"]'
const ACCESSORIES = 'input[aria-label="Lo que dejó con el aparato"]'
const MENU = '[role="menu"]'

export default async ({ js, sleep, shot, key, api, waitFor, cdp }) => {
  /** Clic de verdad con el mouse (el derecho abre el menú) en el centro de un elemento */
  const mouse = async (find, button = 'left') => {
    const at = await js(`(() => {
      const r = (${find}).getBoundingClientRect()
      return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 }
    })()`)
    for (const type of ['mousePressed', 'mouseReleased'])
      await cdp('Input.dispatchMouseEvent', { type, ...at, button, clickCount: 1 })
    await sleep(200)
  }
  const option = (name) =>
    `[...document.querySelectorAll('[role="option"]')].find(o => o.innerText.trim() === ${JSON.stringify(name)})`
  const chip = (group, name) =>
    `[...document.querySelectorAll('[aria-label="${group}"] [role="radio"]')].find(o => o.innerText.trim() === ${JSON.stringify(name)})`
  const options = () =>
    js(`[...document.querySelectorAll('[role="option"]')].map(o => o.innerText.trim())`)
  /** Escribe en un campo borrando lo que tenía */
  const retype = async (sel, text) => {
    await js(
      `(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.select() })()`
    )
    await cdp('Input.insertText', { text })
    await sleep(200)
  }
  const isFocused = (sel) =>
    js(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`)
  const menuText = () => js(`document.querySelector('${MENU}')?.innerText.trim() ?? ''`)
  const toastButton = (text) =>
    `[...document.querySelectorAll('[role="status"] button')].filter(b => b.innerText.includes(${JSON.stringify(text)})).at(-1)`
  const suggestions = async () =>
    (await api('GET', `/device-types/${encodeURIComponent(TV)}/suggestions`)).data

  await sleep(1200)
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1366,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false
  })

  // Datos inventados: la marca con las pulgadas se usó más que ninguna
  const client = (await api('POST', '/clients', { name: 'Cliente listas', phone: '0000008001' }))
    .data
  const tech = (await api('GET', '/technicians')).data[0]
  const note = async (item) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        receivedById: tech.id,
        sendWhatsApp: false,
        items: [item]
      })
    ).data
  const tv = {
    deviceType: TV,
    brand: 'JVC 60',
    defect: 'No prende nada',
    accessories: 'Antena rara'
  }
  const old = await note(tv)
  for (let i = 0; i < 3; i++) await note(tv)
  await note({ deviceType: TV, brand: 'JVC', defect: 'X' })
  await note({ deviceType: 'Freidora rara', brand: 'Oster', defect: 'X' })
  check((await suggestions()).brands.includes('JVC 60'), '"JVC 60" se sugiere como marca')

  // 1. En los botones de marca: clic derecho, y dice lo que va a pasar
  await js(`location.hash = '#/notes/new'`)
  await waitFor(`!!document.querySelector('${DEVICE}')`, 'Nueva nota')
  await retype(DEVICE, 'tele')
  await key('Enter')
  await waitFor(`!!${chip('Marcas más usadas', 'JVC 60')}`, 'el botón de JVC 60')
  await mouse(chip('Marcas más usadas', 'JVC 60'), 'right')
  await shot('quitar-1-boton')
  check((await menuText()) === 'Quitar “JVC 60” de la lista', 'clic derecho ofrece quitarla')
  check(
    (await js(`document.querySelector('${BRAND}').value`)) === '',
    'el clic derecho no la elige'
  )
  await key('Escape')
  check((await menuText()) === '', 'Esc cierra el menú sin quitar nada')
  await mouse(chip('Marcas más usadas', 'JVC 60'), 'right')
  await mouse(`document.querySelector('${MENU} button')`)
  await waitFor(`!${chip('Marcas más usadas', 'JVC 60')}`, 'se quitó')
  await waitFor(`document.body.innerText.includes('“JVC 60” ya no sale en la lista')`, 'el aviso')
  await shot('quitar-2-aviso')
  check(!(await suggestions()).brands.includes('JVC 60'), 'ya no sale, y avisa')
  check((await suggestions()).brands.includes('JVC'), '"JVC" se queda')

  // 2. Deshacer
  await mouse(toastButton('Deshacer'))
  await waitFor(`!!${chip('Marcas más usadas', 'JVC 60')}`, 'regresó')
  check((await suggestions()).brands.includes('JVC 60'), '"Deshacer" la regresa')

  // 3. En la lista de abajo del campo: el cursor y lo escrito se quedan donde estaban
  await retype(BRAND, 'jvc')
  await waitFor(`document.querySelectorAll('[role="option"]').length === 2`, 'las dos')
  await mouse(option('JVC 60'), 'right')
  await shot('quitar-3-lista')
  check((await menuText()).includes('JVC 60'), 'también con clic derecho en la lista')
  check((await isFocused(BRAND)) && (await options()).length === 2, 'la lista sigue abierta')
  await key('Escape')
  check(
    (await menuText()) === '' && (await options()).length === 2,
    'Esc cierra el menú, no la lista'
  )
  await mouse(option('JVC 60'), 'right')
  await key('Enter')
  await waitFor(`document.querySelectorAll('[role="option"]').length === 1`, 'queda una')
  check((await options()).join() === 'JVC', 'queda solo "JVC"')
  check(
    (await isFocused(BRAND)) && (await js(`document.querySelector('${BRAND}').value`)) === 'jvc',
    'con el cursor y lo escrito en su lugar'
  )

  // 4. Escribirla otra vez: se puede usar, pero no vuelve sola a la lista
  await retype(BRAND, 'jvc 60')
  await shot('quitar-4-escrita')
  check(
    await js(`document.body.innerText.includes('“JVC 60” se quitó de la lista')`),
    'si alguien la escribe, dice que se había quitado'
  )
  await note(tv)
  await sleep(500)
  check(
    !(await suggestions()).brands.includes('JVC 60'),
    'aunque la usen otra vez, no regresa sola'
  )
  // Los avisos de hace un momento todavía tapan esa esquina
  await js(`document.querySelectorAll('[aria-label="Cerrar aviso"]').forEach(b => b.click())`)
  await sleep(300)
  await mouse(
    `[...document.querySelectorAll('button')].find(b => b.innerText.includes('Volver a sugerirlo'))`
  )
  await waitFor(`!!${chip('Marcas más usadas', 'JVC 60')}`, 'regresó')
  check(true, '"Volver a sugerirlo" la regresa')
  await mouse(chip('Marcas más usadas', 'JVC 60'), 'right')
  await key('Enter')
  await waitFor(`!${chip('Marcas más usadas', 'JVC 60')}`, 'se quitó otra vez')

  // 5. Las notas que ya la tienen no cambian
  const kept = (await api('GET', `/service-notes/${old.id}`)).data.items[0]
  check(kept.brand === 'JVC 60', 'las notas que ya la tenían siguen igual')

  // 6. Falla, lo que dejó y el aparato
  await retype(DEFECT, 'no prende nada')
  await mouse(option('No prende nada'), 'right')
  await key('Enter')
  await waitFor(`!${option('No prende nada')}`, 'falla')
  await retype(ACCESSORIES, 'antena')
  await mouse(option('Antena rara'), 'right')
  await key('Enter')
  await waitFor(`!${option('Antena rara')}`, 'accesorio')
  const after = await suggestions()
  check(
    !after.defects.includes('No prende nada') && !after.accessories.includes('Antena rara'),
    'igual en las fallas y en lo que dejan con el aparato'
  )
  await retype(DEVICE, 'freidora')
  await waitFor(`!!${option('Freidora rara')}`, 'el aparato')
  await mouse(option('Freidora rara'), 'right')
  await key('Enter')
  await waitFor(`!${option('Freidora rara')}`, 'aparato')
  check(true, 'y en los aparatos')

  // 7. Desde la otra PC: la lista abierta se actualiza sola
  await retype(DEVICE, 'tele')
  await key('Enter')
  await waitFor(`!!${chip('Marcas más usadas', 'JVC')}`, 'otra vez en la TV')
  await api('PUT', '/suggestions/hidden', { list: 'brand', device: TV, name: 'JVC', hidden: true })
  await waitFor(`!${chip('Marcas más usadas', 'JVC')}`, 'cambio de la otra PC')
  check(true, 'si la quitan en la otra PC, aquí desaparece sola')

  // 8. Etiquetas, y dentro de una ventana (Mis productos)
  await js(`localStorage.setItem('chentel-label-kind', 'laptop'); location.hash = '#/labels'`)
  await sleep(300)
  await js(
    `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.innerText.includes('salir sin guardar'))?.click()`
  )
  await waitFor(`!!document.querySelector('#l-model')`, 'Etiquetas')
  await retype('#l-model', 'hp')
  const models = await options()
  await mouse(option(models[1]), 'right')
  await key('Enter')
  await waitFor(`!${option(models[1])}`, 'modelo')
  check((await options()).length === models.length - 1, `en Etiquetas también (${models[1]})`)
  await api('POST', '/products', {
    description: 'Laptop para quitar',
    purchasePrice: 100,
    status: 'for_sale'
  })
  await js(`localStorage.setItem('chentel-products-tab', 'for_sale'); location.hash = '#/products'`)
  const ROW = `[...document.querySelectorAll('tbody tr')].find(tr => tr.innerText.includes('Laptop para quitar'))`
  await waitFor(`!!(${ROW})`, 'el producto')
  await js(
    `[...(${ROW}).querySelectorAll('button')].find(b => b.textContent.includes('Editar')).click()`
  )
  await waitFor(`!!document.querySelector('[role="dialog"]')`, 'Editar')
  await js(
    `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes('Datos para la etiqueta')).click()`
  )
  await sleep(200)
  await retype('#sp-name', 'hp')
  await waitFor(`!!document.querySelector('[role="option"]')`, 'los modelos')
  check(!(await options()).includes(models[1]), 'lo que se quitó en Etiquetas tampoco sale aquí')
  await mouse(option(models[0]), 'right')
  await shot('quitar-5-ventana')
  check(
    await js(`(() => {
      const menu = document.querySelector('${MENU}')
      const r = menu.getBoundingClientRect()
      return menu.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })()`),
    'dentro de una ventana, el menú sale encima'
  )
  await key('Escape')
  check(
    (await menuText()) === '' && (await options()).length > 0,
    'Esc cierra el menú, no la ventana ni la lista'
  )
  await mouse(option(models[0]), 'right')
  await mouse(`document.querySelector('${MENU} button')`)
  await waitFor(`!${option(models[0])}`, 'modelo desde la ventana')
  check(
    await js(
      `!!document.querySelector('[role="dialog"]') && document.querySelector('#sp-name').value === 'hp'`
    ),
    'se quita sin cerrar la ventana'
  )
  // El aviso sale afuera de la ventana: tocarlo la cerraba y se perdía lo escrito
  const windowKept = `!!document.querySelector('[role="dialog"][data-state="open"]') && document.querySelector('#sp-name').value === 'hp'`
  await mouse(toastButton('Deshacer'))
  await waitFor(`!!${option(models[0])}`, 'regresó desde la ventana')
  check(
    (await js(windowKept)) && (await isFocused('#sp-name')),
    '"Deshacer" tampoco la cierra, y el cursor sigue en su campo'
  )
  await mouse(`document.querySelector('[data-toaster] [aria-label="Cerrar aviso"]')`)
  check(await js(windowKept), 'ni cerrar un aviso')

  // 9. Queda en el historial
  await api('POST', '/admin/unlock', { pin: '1234' })
  const history = (await api('GET', '/settings/audit?limit=200')).data.map((e) => e.summary)
  check(
    history.some((s) => s.includes(`“JVC 60” de las marcas de ${TV}`)),
    'el historial dice qué se quitó y de dónde'
  )
}
