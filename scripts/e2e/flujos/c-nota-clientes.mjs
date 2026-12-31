// La nota y los clientes: una sola tarjeta con un aparato, corregir de quién es, quitar un aparato y
// recuperarlo, sugerencias al editar, el borrador de Nueva nota y juntar dos fichas de la misma persona.
//   node scripts/e2e/driver.mjs scripts/e2e/flujos/c-nota-clientes.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, cdp, waitFor }) => {
  const front = `[...document.querySelectorAll('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')].at(-1)`
  const click = async (text, scope = 'document.body') => {
    const ok = await js(`(() => {
      const el = [...(${scope}?.querySelectorAll('button, a, [role="menuitem"], [role="option"], [role="radio"], label') ?? [])]
        .find(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      el?.click(); return !!el
    })()`)
    if (!ok) throw new Error(`No se pudo dar clic en "${text}"`)
    await sleep(400)
  }
  const see = (text) => waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, text)
  const opened = (text) => waitFor(`${front}?.innerText.includes(${JSON.stringify(text)})`, text)
  const closed = () => waitFor(`!${front}`, 'se cerró la ventana')
  const mores = `[...document.querySelectorAll('main button')].filter(b => b.textContent.trim() === 'Más')`
  const more = async (i = 0) => {
    await js(`${mores}[${i}].focus()`)
    await key('Enter')
    await waitFor(`!!document.querySelector('[role="menu"]')`, 'el menú')
    return js(`document.querySelector('[role="menu"]').innerText`)
  }
  const pick = (text) => click(text, `document.querySelector('[role="menu"]')`)
  const open = async (hash) => {
    await js(`location.hash = '#/settings'`)
    await sleep(300)
    await js(`location.hash = ${JSON.stringify(hash)}`)
    await sleep(900)
  }
  const load = async (n) => (await api('GET', `/service-notes/${n.id}`)).data
  const clear = async (sel) => {
    await js(`(() => { const i = document.querySelector('${sel}'); i.focus(); i.select() })()`)
    await key('Backspace')
  }
  const option = (text) =>
    `[...document.querySelectorAll('[role="option"]')].find(o => o.innerText.includes(${JSON.stringify(text)}))`

  await sleep(1500)
  const stamp = String(Date.now()).slice(-5)
  const phone = (n) => `00000${stamp}`.slice(0, 9) + n
  const person = async (name, n) =>
    (await api('POST', '/clients', { name, phone: phone(n), phoneCountry: 'mx' })).data
  const make = async (client, items = [{}]) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        items: items.map((i) => ({
          deviceType: 'laptop',
          brand: 'HP',
          defect: 'No prende',
          ...i
        })),
        sendWhatsApp: false
      })
    ).data

  // 1. Un aparato: una tarjeta, un ID, un estado y un "Más"
  const nora = await person('Nora Prueba Uno', 1)
  const pablo = await person('Pablo Prueba Dos', 2)
  const a = await make(nora)
  await open(`#/notes/${a.id}`)
  await see(a.ticketNumber)
  const count = (text) =>
    js(`document.querySelector('main').innerText.split(${JSON.stringify(text)}).length - 1`)
  check((await count(a.ticketNumber)) === 1, 'el ID sale una vez')
  check((await js(`${mores}.length`)) === 1, 'hay un solo "Más"')
  check((await js(`document.querySelectorAll('main article').length`)) === 1, 'y una tarjeta')
  const menu = await more()
  for (const text of ['Editar', 'Corregir cliente', 'WhatsApp a mano', 'Papelera'])
    check(menu.includes(text), `el Más tiene "${text}"`)
  check(!menu.includes('tiqueta'), 'la etiqueta solo está en su botón')
  await shot('f1-una-tarjeta-menu')

  // 2. Era de otro cliente
  await pick('Corregir cliente')
  await opened(`Corregir ${a.ticketNumber}`)
  await waitFor(`document.querySelector('#client-name')?.value === 'Nora Prueba Uno'`, 'su nombre')
  await shot('f2-corregir')
  await clear('#client-name')
  await type('#client-name', 'pablo prueba')
  await waitFor(`!!${option(phone(2).slice(-4))}`, 'Pablo en la lista')
  await js(`${option('Pablo Prueba Dos')}.click()`)
  await sleep(400)
  check(
    (await js(`document.querySelector('#client-phone').value.replace(/\\D/g, '')`)) === phone(2),
    'pone su teléfono'
  )
  await shot('f3-corregir-otro')
  await click('Guardar', front)
  await closed()
  await see(`${a.ticketNumber} quedó corregida`)
  await see('La ficha de Nora Prueba Uno se quedó sin notas')
  await see('Pablo Prueba Dos')
  const fixed = await load(a)
  check(fixed.clientId === pablo.id, 'la nota es de Pablo')
  await shot('f4-corregida')
  await click('Mandar esa ficha a la Papelera')
  await see('Nora Prueba Uno se mandó a la Papelera')
  await click('Deshacer')
  await waitFor(`document.body.innerText.includes('Nora Prueba Uno')`, 'regresó')

  // 3. Editar sugiere marca y falla
  await more()
  await pick('Editar')
  await sleep(700)
  const brandId = await js(
    `[...document.querySelectorAll('article input')].find(i => i.value === 'HP')?.id`
  )
  check(!!brandId, 'se edita en su tarjeta')
  await clear(`#${brandId}`)
  await type(`#${brandId}`, 'le')
  await waitFor(`!!${option('Lenovo')}`, 'sugiere Lenovo')
  await shot('f5-editar-sugiere')
  await js(`${option('Lenovo')}.click()`)
  await sleep(200)
  await click('Guardar', `document.querySelector('article')`)
  await sleep(700)
  check((await load(a)).items[0].brand === 'Lenovo', 'y se guarda')

  // 4. Quitar un aparato: los demás conservan su letra
  const b = await make(pablo, [{}, { brand: 'Dell' }, { brand: 'Acer' }])
  await open(`#/notes/${b.id}`)
  await see(`${b.ticketNumber}-C`)
  await more(2)
  await pick('Quitar')
  await opened('se va a la Papelera')
  await click('Quitar aparato', front)
  await see(`Se quitó ${b.ticketNumber}-B`)
  await waitFor(`!document.querySelector('main').innerText.includes('Dell')`, 'ya no está')
  check((await count(`${b.ticketNumber}-C`)) >= 1, 'la C sigue siendo la C')
  await shot('f6-quitado')
  await click('Deshacer')
  await waitFor(`document.querySelector('main').innerText.includes('Dell')`, 'regresó')
  check((await load(b)).items.map((i) => i.letter).join('') === 'ABC', 'con su letra y su lugar')

  // …y desde la Papelera
  await more(2)
  await pick('Quitar')
  await click('Quitar aparato', front)
  await waitFor(`!document.querySelector('main').innerText.includes('Dell')`, 'quitado otra vez')
  await js(`location.hash = '#/settings'`)
  await sleep(700)
  await click('Papelera', `[...document.querySelectorAll('nav')].at(-1)`)
  await see(`${b.ticketNumber}-B · Pablo Prueba Dos`)
  await shot('f7-papelera')
  await click('Recuperar', `document.querySelector('main')`)
  await waitFor(
    `!document.querySelector('main').innerText.includes('${b.ticketNumber}-B · Pablo')`,
    'salió de la Papelera'
  )
  check((await load(b)).items.length === 3, 'está de vuelta en su nota')

  // 5. Borrador: se cerró el programa a media nota
  await open('#/notes/new')
  await type('#client-name', 'Rosa Borrador')
  await js(`document.querySelector('[role="radio"]').click()`)
  await sleep(900)
  // Volver a cargar la ventana es como cerrar y abrir: no pregunta nada
  await cdp('Page.reload')
  await sleep(2500)
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('main')`, 'abrió')
  await js(`location.hash = '#/notes/new'`)
  await see('Tienes una nota sin terminar de la')
  check(
    (await js(`document.querySelector('#client-name').value`)) === '',
    'no la llena sin preguntar'
  )
  await shot('f8-borrador')
  await click('Seguir', `document.querySelector('main')`)
  check(
    (await js(`document.querySelector('#client-name').value`)) === 'Rosa Borrador',
    '"Seguir" regresa lo escrito'
  )
  check(!(await js(`document.body.innerText.includes('sin terminar')`)), 'y ya no lo ofrece')
  await js(`document.querySelector('a[href="#/clients"]').click()`)
  await opened('¿Salir sin guardar?')
  await click('Sí, salir sin guardar', front)
  await sleep(700)
  await js(`location.hash = '#/notes/new'`)
  await sleep(900)
  check(
    !(await js(`document.body.innerText.includes('sin terminar')`)),
    'al salir a propósito se borra'
  )

  // 6. La misma persona en dos fichas
  const p2 = await person('Pablo Prueba D.', 3)
  await make(p2)
  await open(`#/clients/${pablo.id}`)
  await see('Pablo Prueba Dos')
  await click('Juntar con otra ficha')
  await opened('¿Cuál es la otra?')
  check(!(await js(`!!${option(phone(2).slice(-4))}`)), 'en la lista no sale la misma ficha')
  await clear('#merge-other')
  await type('#merge-other', 'pablo prueba')
  await waitFor(`!!${option('Pablo Prueba D.')}`, 'la otra')
  await js(`${option('Pablo Prueba D.')}.click()`)
  await opened('No se puede deshacer')
  const preview = await js(`document.querySelector('[data-merge-preview]').innerText`)
  check(
    preview.includes('1 nota pasa a esta ficha (queda con 3)') && preview.includes('desaparece'),
    'dice qué va a pasar'
  )
  await shot('f9-juntar')
  await click('Juntar las dos fichas', front)
  await closed()
  await see('Quedó en una sola ficha')
  await see('También aparece como: Pablo Prueba D.')
  await sleep(500)
  await shot('f10-juntas')
  check((await api('GET', `/clients/${pablo.id}`)).data.noteCount === 3, 'con sus tres notas')
  check((await api('GET', `/clients/${p2.id}`)).status === 404, 'y la otra ya no existe')
}
