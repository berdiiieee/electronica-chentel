// Atajos de teclado (decisión del usuario, 23 dic 2026: acomodarlos de cero): F2–F8 van a lo del
// menú, F9 presiona el botón negro, Esc regresa, F1 enseña la lista, y las flechas en las tablas.
// Una nota completa sin tocar el mouse está en c-atajos-nota.mjs.
//   npm run e2e -- scripts/e2e/flujos/c-atajos.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

const CTRL = 2
const DIALOG = '[role="dialog"][data-state="open"]'
const SECTIONS = [
  ['F2', '#/notes/new', 'Nueva nota'],
  ['F3', '#/notes', 'Notas'],
  ['F4', '#/clients', 'Clientes'],
  ['F5', '#/products', 'Mis productos'],
  ['F6', '#/partes', 'Partes'],
  ['F7', '#/labels', 'Etiquetas'],
  ['F8', '#/stats', 'Estadísticas']
]

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const hash = () => js('location.hash')
  const body = () => js('document.body.innerText')
  const count = (sel) => js(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const dialog = () =>
    js(`[...document.querySelectorAll('${DIALOG}')].at(-1)?.querySelector('h2')?.innerText ?? ''`)
  const focused = () =>
    js(`(() => {
      const el = document.activeElement
      return el.getAttribute('aria-label') ?? el.innerText?.split('\\n')[0] ?? el.id
    })()`)
  /** Qué botones dicen "F9" en la pantalla o en la ventana de enfrente (debe ser uno) */
  const f9 = () =>
    js(`(() => {
      const front = [...document.querySelectorAll('${DIALOG}')].at(-1) ?? document.querySelector('main')
      return [...front.querySelectorAll('button, a')]
        .filter(b => getComputedStyle(b, '::after').content.includes('F9'))
        .map(b => b.innerText.trim())
        .join(' | ')
    })()`)
  /** Dos F9 seguidos cuentan como uno: entre uno y otro se espera lo que tarda en leerse */
  const main = async () => {
    await sleep(450)
    await key('F9')
  }
  const goTo = async (keyName, to, wait) => {
    await key(keyName)
    await waitFor(`location.hash === '${to}'`, `${keyName} va a ${to}`)
    if (wait) await waitFor(wait, to)
  }
  const click = (text, scope = 'main') =>
    js(`[...document.querySelectorAll(${JSON.stringify(scope)} + ' button, ' + ${JSON.stringify(scope)} + ' a')]
      .find(b => b.innerText.includes(${JSON.stringify(text)})).click()`)

  await sleep(1200)
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 860,
    deviceScaleFactor: 1,
    mobile: false
  })
  await sleep(400)

  // 1. F2 a F8, en el orden del menú, y cada tecla a la vista
  const chips = await js(
    `[...document.querySelectorAll('aside kbd')].map(k => k.innerText.trim()).join()`
  )
  check(chips === 'F2,F3,F4,F5,F6,F7,F8,F1', `el menú enseña sus teclas en orden (${chips})`)
  for (const [k, to, name] of SECTIONS) {
    await goTo(k, to)
    check(
      await js(
        `[...document.querySelectorAll('aside button, aside a')].some(b => b.innerText.includes('${name}') && b.innerText.includes('${k}'))`
      ),
      `${k} → ${name}`
    )
    if (k === 'F8') await waitFor(`!!document.querySelector('${DIALOG}')`, 'Estadísticas pide PIN')
  }

  // Con una ventana abierta (el PIN) las teclas de ir a otra pantalla no la quitan
  await key('F3')
  check((await hash()) === '#/stats' && !!(await dialog()), 'con una ventana abierta no se va')
  await key('Escape')
  await waitFor(`!document.querySelector('${DIALOG}')`, 'Esc cerró la ventana')
  check((await f9()) === 'Poner el PIN', 'sin PIN, F9 es "Poner el PIN"')

  // 2. F1: la lista completa
  await key('F1')
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'F1')
  await sleep(250)
  await shot('atajos-1-lista')
  const list = await js(`document.querySelector('${DIALOG}').innerText`)
  check(
    SECTIONS.every(([k, , name]) => list.includes(k) && list.includes(name)) &&
      ['F9', 'Esc', 'Ctrl', 'Clic derecho'].every((t) => list.includes(t)),
    'F1 enseña todos los atajos'
  )
  check((await dialog()) === 'Atajos de teclado', 'y se llama "Atajos de teclado"')
  await key('F1')
  await waitFor(`!document.querySelector('${DIALOG}')`, 'F1 otra vez la cierra')

  // 3. Flechas en Notas
  const tech = (await api('GET', '/technicians')).data[0]
  const client = (await api('POST', '/clients', { name: 'Prueba de teclado', phone: '0000007001' }))
    .data
  const createNote = async (...items) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        receivedById: tech.id,
        sendWhatsApp: false,
        items
      })
    ).data
  const { id: noteId } = await createNote({
    deviceType: 'TV / Television',
    brand: 'JVC',
    defect: 'No enciende'
  })
  const item = async () => (await api('GET', `/service-notes/${noteId}`)).data.items[0]
  await goTo('F3', '#/notes')
  await waitFor(`document.querySelectorAll('main tbody tr').length > 3`, 'las notas')
  await sleep(500)
  const row = () =>
    js(`[...document.querySelectorAll('main tbody tr')].indexOf(document.activeElement)`)
  await key('ArrowDown')
  check((await row()) === 0, '↓ baja del buscador al primer renglón')
  await key('ArrowDown')
  await key('ArrowDown')
  check((await row()) === 2, '↓↓ pasa al tercero')
  await shot('atajos-6-tabla')
  await key('ArrowUp')
  await key('ArrowUp')
  await key('ArrowUp')
  check((await focused()) === 'Buscar notas', '↑ desde el primero regresa al buscador')
  await key('ArrowDown')
  await key('ArrowDown')
  const second = await js(`document.activeElement.querySelector('td').innerText.trim()`)
  await key('Enter')
  await waitFor(`!!document.querySelector('article')`, 'Enter abre el renglón')
  check((await body()).includes(second), `Enter abre el renglón marcado (${second})`)

  // Con el menú "Más" abierto las teclas son del menú
  await js(
    `[...document.querySelectorAll('article button')].find(b => b.innerText.includes('Más')).focus()`
  )
  await key('Enter')
  await waitFor(`!!document.querySelector('[role="menu"]')`, 'el menú Más')
  const at = await hash()
  await key('F4')
  check(
    (await hash()) === at && (await count('[role="menu"]')) === 1,
    'con un menú abierto no se va'
  )
  await key('Escape')
  await waitFor(`!document.querySelector('[role="menu"]')`, 'Esc cierra el menú')
  await sleep(300)
  check((await hash()) === at, 'y Esc cierra solo el menú')

  // 4. Editar un aparato: F9 guarda los cambios
  await js(`location.hash = '#/notes/${noteId}'`)
  await waitFor(`document.body.innerText.includes('Prueba de teclado')`, 'la nota')
  await js(
    `[...document.querySelectorAll('article button')].find(b => b.innerText.includes('Más')).focus()`
  )
  await key('Enter')
  await waitFor(`!!document.querySelector('[role="menu"]')`, 'el menú Más')
  await click('Editar datos', '[role="menu"]').catch(() => undefined)
  await js(
    `[...document.querySelectorAll('[role="menuitem"]')].find(b => b.innerText.includes('Editar datos'))?.click()`
  )
  await waitFor(`!!document.querySelector('#edit-model')`, 'editar')
  check((await f9()) === 'Guardar cambios', 'editando, F9 es "Guardar cambios"')
  await type('#edit-model', 'LT-32')
  await key('Escape')
  check((await count('#edit-model')) === 1, 'Esc en un campo no cierra lo que se edita')
  await main()
  await waitFor(`!document.querySelector('#edit-model')`, 'guardó')
  check((await item()).model === 'LT-32', 'F9 guarda lo editado')

  // 5. Dos aparatos listos: F9 entrega los dos
  const two = await createNote(
    { deviceType: 'Laptop', brand: 'HP', defect: 'Uno' },
    { deviceType: 'Laptop', brand: 'Dell', defect: 'Dos' }
  )
  await js(`location.hash = '#/notes/${two.id}'`)
  await waitFor(`document.querySelectorAll('article').length === 2`, 'dos aparatos')
  const inA = `document.querySelector('article[aria-label$="-A"] [data-main-key]')`
  check(await js(`!!${inA}`), 'con dos en taller, F9 es el del primero')
  for (const it of two.items)
    await api('POST', `/service-notes/${two.id}/items/${it.id}/ready`, {
      finalCost: 100,
      repairedById: tech.id,
      sendWhatsApp: false
    })
  await waitFor(`document.body.innerText.includes('Entregar todo (2)')`, 'Entregar todo')
  await sleep(300)
  check((await f9()) === 'Entregar todo (2)', 'con los dos listos, F9 es "Entregar todo"')
  await shot('atajos-7-dos')

  // 6. Clientes: F9 registra, y en la ficha hace nota o guarda
  await goTo('F4', '#/clients', `!!document.querySelector('main tbody tr')`)
  await main()
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'Nuevo cliente')
  check((await dialog()) === 'Nuevo cliente', 'en Clientes, F9 es "Nuevo cliente"')
  await cdp('Input.insertText', { text: 'Cliente con teclado' })
  await type('#new-client-phone', '0000007002')
  await main()
  await waitFor(`/^#\\/clients\\/./.test(location.hash)`, 'su ficha')
  await waitFor(`!!document.querySelector('#c-email')`, 'la ficha')
  check((await f9()) === 'Nueva nota para este cliente', 'en su ficha, F9 es hacerle una nota')
  await type('#c-email', 'x@example.com')
  await sleep(150)
  check((await f9()) === 'Guardar cambios', 'con cambios, F9 los guarda')
  await main()
  await waitFor(`document.body.innerText.includes('Datos guardados')`, 'guardado')
  check(true, 'y sí los guarda')
  // Cancelar otro teléfono con Esc no se sale de la ficha
  await click('Agregar otro')
  await sleep(200)
  await key('Escape')
  await sleep(300)
  check(/^#\/clients\/./.test(await hash()), 'Esc cancela el otro número, sin salirse de la ficha')
  await js(`document.activeElement.blur()`)
  await main()
  await waitFor(`location.hash === '#/notes/new'`, 'Nueva nota para este cliente')
  await waitFor(
    `document.querySelector('#client-name')?.value === 'Cliente con teclado'`,
    'con el cliente puesto'
  )
  check(true, 'F9 en la ficha abre su nota con el cliente ya puesto')
  await key('Escape')
  await js(`document.activeElement.blur()`)
  await key('Escape')
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'pregunta antes de salir')
  check((await dialog()) === '¿Salir sin guardar?', 'Esc con datos escritos pregunta antes')
  check((await f9()) === '', 'y F9 no es "salir sin guardar"')
  await main()
  check((await count(DIALOG)) === 1, 'F9 ahí no hace nada')
  await js(
    `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.innerText.includes('salir sin guardar')).click()`
  )
  await waitFor(`location.hash === '#/notes'`, 'salió')

  // 7. Partes: ↓ llega a los botones del renglón
  await goTo('F6', '#/partes', `!!document.querySelector('main tbody tr')`)
  check((await focused()) === 'Buscar partes', 'el cursor queda en el buscador')
  await key('ArrowDown')
  check((await focused()).includes('Usé'), '↓ baja al botón "Usé…"')
  await key('ArrowRight')
  check((await focused()).includes('Compré más'), '→ pasa al de junto')
  await key('ArrowDown')
  check((await focused()).includes('Compré más'), '↓ pasa al mismo botón del renglón de abajo')
  await shot('atajos-8-partes')
  await key('F6')
  check((await focused()) === 'Buscar partes', 'F6 otra vez regresa al buscador')
  await main()
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'Nueva parte')
  check((await dialog()) === 'Nueva parte', 'F9 es "Nueva parte"')
  await key('Escape')
  await waitFor(`!document.querySelector('${DIALOG}')`, 'cerró')
  await goTo('F5', '#/products', `!!document.querySelector('main input')`)
  await main()
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'Nuevo producto')
  check((await dialog()) === 'Nuevo producto', 'en Mis productos, "Nuevo producto"')
  await key('Escape')
  await waitFor(`!document.querySelector('${DIALOG}')`, 'cerró')

  // 8. Ctrl+F busca aquí, o en Notas si la pantalla no tiene buscador; Ctrl+P va a Etiquetas
  await js(`document.activeElement.blur()`)
  await key('f', CTRL)
  check((await focused()) === 'Buscar productos', 'Ctrl+F pone el cursor en el buscador de aquí')
  await key('p', CTRL)
  await waitFor(`location.hash === '#/labels'`, 'Ctrl+P sin nota abierta')
  check(true, 'Ctrl+P sin nota abierta va a Etiquetas')
  await key('f', CTRL)
  await waitFor(`location.hash === '#/notes'`, 'Ctrl+F en Etiquetas')
  check(true, 'donde no hay buscador, Ctrl+F va al de Notas')

  // 9. Menú reducido: la tecla sale al pasar el mouse, y Esc cierra solo el menú
  await js(`location.hash = '#/notes/${noteId}'`)
  await waitFor(`!!document.querySelector('article')`, 'detalle')
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1100,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false
  })
  await sleep(500)
  check(
    (await js(`document.querySelector('aside a[href="#/clients"]').title`)) === 'Clientes (F4)',
    'reducido a íconos, la tecla sale al pasar el mouse'
  )
  await js(`document.querySelector('aside button[aria-label="Abrir el menú"]').click()`)
  await waitFor(`!!document.querySelector('[data-nav-overlay]')`, 'menú encima')
  await sleep(200)
  await shot('atajos-9-menu')
  await key('Escape')
  await waitFor(`!document.querySelector('[data-nav-overlay]')`, 'cerró el menú')
  await sleep(300)
  check((await hash()).endsWith(noteId), 'Esc cierra solo el menú de encima')
}
