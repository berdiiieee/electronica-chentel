// Etapa C de la 1.0.9. Nueva nota solo con Enter, F9 lleva a lo que falta, cambiar el aparato no
// borra lo escrito, el cursor en el precio al entregar, y las listas: al regresar siguen la
// búsqueda y el lugar, por el menú empiezan limpias. También Partes agotadas y "Garantía" en Costo.
//   E2E_DB=<base sembrada> node scripts/e2e/driver.mjs scripts/e2e/flujos/c-nueva-nota-listas.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}
const DIALOG = '[role="dialog"][data-state="open"]'
const BOX = `document.querySelector('main table').parentElement`

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const write = async (text) => {
    await cdp('Input.insertText', { text })
    await sleep(250)
  }
  const enter = async () => {
    await key('Enter')
    await sleep(250)
  }
  const at = () =>
    js(`(() => {
      const el = document.activeElement
      return el.id || el.closest('[role="radiogroup"]')?.id || el.innerText?.split('\\n')[0]
    })()`)
  const value = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).value`)
  const click = (text, scope = 'main') =>
    js(`[...document.querySelectorAll('${scope} button, ${scope} a, ${scope} [role="radio"]')]
      .find(b => b.innerText.trim().includes(${JSON.stringify(text)})).click()`)
  const rows = () => js(`document.querySelectorAll('main tbody tr').length`)
  const openForm = async () => {
    await key('F2')
    await waitFor(`!!document.querySelector('#client-name')`, 'Nueva nota')
    await sleep(500)
  }
  const goTo = async (k, to) => {
    await key(k)
    await waitFor(`location.hash === '${to}' && !!document.querySelector('main tbody tr')`, to)
    await sleep(500)
  }

  await sleep(1200)
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1366,
    height: 768,
    deviceScaleFactor: 1,
    mobile: false
  })
  const techs = (await api('GET', '/technicians')).data
  check(techs.length > 1, 'hay varios técnicos')

  // 1. Todo con Enter, sin tocar el mouse y sin que haya un técnico recordado
  await js(`localStorage.removeItem('chentel-last-technician')`)
  await openForm()
  await key('F9')
  check((await at()) === 'client-name', 'vacía, F9 lleva al nombre')
  await write('Prueba Solo Teclado')
  await enter()
  check((await at()) === 'client-phone', 'Enter → teléfono')
  await write('0000008001')
  await enter()
  await sleep(500)
  check((await at())?.endsWith('-device'), 'Enter → aparato')
  await write('Laptop')
  await enter()
  check((await at()).endsWith('-brand'), 'Enter → marca')
  await write('Marca Inventada')
  await enter()
  check((await at()).endsWith('-defect'), 'Enter → falla')
  await write('Falla inventada')
  await enter()
  check((await at()).endsWith('-accessories'), 'Enter → ¿dejó algo más?')
  await enter()
  check((await at()) === 'note-received', 'Enter → ¿quién recibió?')
  check(
    await js(`(() => {
      const r = document.activeElement.getBoundingClientRect()
      const bar = document.querySelector('[data-main-key]').closest('.sticky').getBoundingClientRect()
      return r.top >= 0 && r.bottom <= bar.top
    })()`),
    'y se ve completo, no queda detrás de la barra de guardar'
  )
  await shot('n1-quien-recibio')
  await enter()
  check((await at()) === 'Guardar nota', 'al elegirlo, el cursor llega a "Guardar nota"')

  // 2. Cambiar el aparato no borra marca ni falla
  await click('Celular')
  await sleep(300)
  check(
    (await value('[id$="-brand"]')) === 'Marca Inventada' &&
      (await value('[id$="-defect"]')) === 'Falla inventada',
    'cambiar de aparato conserva la marca y la falla'
  )

  // 3. F9 lleva a lo primero que falte
  await js(`(() => {
    const el = document.querySelector('[id$="-defect"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(200)
  await js(`document.querySelector('#client-name').focus()`)
  await sleep(450)
  await key('F9')
  await sleep(200)
  check((await value('[id$="-defect"]')) === '', 'sin falla')
  check((await at()).endsWith('-defect'), 'F9 lleva a la falla, que es lo que falta')
  await write('Otra falla')
  await sleep(450)
  await key('F9')
  await waitFor(`document.body.innerText.includes('Nota guardada')`, 'guardada')
  check(true, 'ya completa, F9 la guarda')

  // 4. Elegir quién recibió con el mouse antes que lo demás no mueve la pantalla
  await openForm()
  await click(techs[0].name)
  await sleep(300)
  check((await at()) !== 'client-phone', 'elegir quién recibió primero no brinca a otro campo')

  // 5. Al entregar, el cursor empieza en el precio (también con varios)
  const client = (await api('GET', '/clients?q=fernanda')).data[0]
  const make = async (items) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        sendWhatsApp: false,
        items: items.map((i) => ({ deviceType: 'Laptop', brand: 'HP', defect: 'No prende', ...i }))
      })
    ).data
  const three = await make([{}, {}, {}])
  for (const [i, finalCost] of [
    [0, 100],
    [1, 200]
  ])
    await api('POST', `/service-notes/${three.id}/items/${three.items[i].id}/ready`, { finalCost })
  await js(`location.hash = '#/notes/${three.id}'`)
  await waitFor(`document.body.innerText.includes('Entregar los 2 listos')`, 'dos listos')
  await click('Entregar los 2 listos')
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'Entregar')
  await sleep(300)
  check(
    (await at()) === `deliver-price-${three.items[0].id}`,
    'el cursor empieza en el precio, no en "Se lleva todo"'
  )
  const marked = () =>
    js(`document.querySelectorAll('${DIALOG} li [role="checkbox"][aria-checked="true"]').length`)
  check((await marked()) === 2, 'marca solo los listos')
  await enter()
  check((await marked()) === 2, 'y un Enter no marca lo que sigue en reparación')
  await shot('n2-entregar')
  await key('Escape')
  await waitFor(`!document.querySelector('${DIALOG}')`, 'cerró')

  // 6. Garantía: la lista no dice "$0.00 rev."
  const old = await make([{}])
  await api('POST', `/service-notes/${old.id}/items/${old.items[0].id}/ready`, { finalCost: 300 })
  await api('POST', `/service-notes/${old.id}/deliver`, {
    itemIds: [old.items[0].id],
    sendWhatsApp: false
  })
  const again = await api('POST', `/service-notes/${old.id}/warranty`, {
    itemId: old.items[0].id,
    defect: 'Otra vez',
    receivedById: techs[0].id,
    sendWhatsApp: false
  })
  check(again.status < 300, 'entró por garantía')
  await goTo('F3', '#/notes')
  const rowOf = (id) =>
    js(
      `[...document.querySelectorAll('main tbody tr')].find(r => r.innerText.includes('${id}'))?.innerText ?? ''`
    )
  const line = await rowOf(again.data.ticketNumber)
  check(/Garantía/.test(line) && !/\$0\.00/.test(line), 'en Costo dice "Garantía"')
  await shot('n3-garantia')

  // 7. Notas: lugar y búsqueda al regresar. Con más de 50, para que haya bajado más
  for (let i = 0; i < 30; i++) await Promise.all(Array.from({ length: 4 }, () => make([{}])))
  await key('F4')
  await waitFor(`location.hash === '#/clients'`, 'Clientes')
  await goTo('F3', '#/notes')
  check((await rows()) === 50, 'empieza con 50')
  for (const n of [100, 120]) {
    await js(`${BOX}.scrollTo({ top: ${BOX}.scrollHeight })`)
    await waitFor(`document.querySelectorAll('main tbody tr').length >= ${n}`, `${n} notas`)
  }
  await js(`${BOX}.scrollTo({ top: 4000 })`)
  await sleep(300)
  const loaded = await rows()
  const top = await js(`${BOX}.scrollTop`)
  check(top === 4000, 'bajó en la lista')
  const openRow = async () => {
    await js(`(() => {
      const box = ${BOX}.getBoundingClientRect()
      const r = [...document.querySelectorAll('main tbody tr')].find(r => r.getBoundingClientRect().top > box.top + 100)
      r.click()
    })()`)
    await waitFor(`!!document.querySelector('article')`, 'la nota')
    await sleep(300)
  }
  const escape = async (to) => {
    await js(`document.activeElement.blur()`)
    await key('Escape')
    await waitFor(`location.hash === '${to}' && !!document.querySelector('main tbody tr')`, to)
    await sleep(600)
  }
  await openRow()
  await escape('#/notes')
  check(
    (await rows()) >= loaded && Math.abs((await js(`${BOX}.scrollTop`)) - top) < 2,
    'al regresar de una nota sigue en el mismo lugar, con todo lo que ya había bajado'
  )
  await shot('n4-mismo-lugar')
  await openRow()
  await key('F3')
  await waitFor(`location.hash === '#/notes' && !!document.querySelector('main tbody tr')`, 'F3')
  await sleep(500)
  check((await js(`${BOX}.scrollTop`)) === 0 && (await rows()) === 50, 'con F3 empieza arriba')

  const SEARCH = 'input[aria-label="Buscar notas"]'
  await type(SEARCH, 'fernanda')
  await waitFor(`document.body.innerText.includes('Buscando “fernanda”')`, 'busca')
  await sleep(600)
  await openRow()
  await escape('#/notes')
  check((await value(SEARCH)) === 'fernanda', 'al regresar sigue la búsqueda')
  check(
    await js(`document.activeElement === document.querySelector('${SEARCH}')
      && document.activeElement.selectionEnd - document.activeElement.selectionStart === 8`),
    'y queda marcada, para teclear otra encima'
  )
  await js(`document.querySelector('aside a[href="#/notes"]').click()`)
  await sleep(600)
  check((await value(SEARCH)) === '', '"Notas" en el menú la limpia')

  // 8. Clientes igual, y una búsqueda vieja no revive
  await goTo('F4', '#/clients')
  const CLIENTS = 'input[aria-label="Buscar cliente"]'
  await type(CLIENTS, 'fernanda')
  await waitFor(`document.body.innerText.includes('con “fernanda”')`, 'busca cliente')
  await js(`document.querySelector('main tbody tr').click()`)
  await waitFor(`!!document.querySelector('#c-email')`, 'la ficha')
  await sleep(300)
  await escape('#/clients')
  check((await value(CLIENTS)) === 'fernanda', 'en Clientes también sigue la búsqueda')
  await goTo('F3', '#/notes')
  await goTo('F4', '#/clients')
  check((await value(CLIENTS)) === '', 'con F4 empieza limpio')

  // 9. Partes: buscar encuentra lo agotado
  const part = (await api('POST', '/parts', { name: 'Pieza Agotada Prueba', quantity: 1 })).data
  await api('POST', `/parts/consume`, { partIds: [part.id], quantity: 1 })
  await goTo('F6', '#/partes')
  await type('input[aria-label="Buscar partes"]', 'agotada prueba')
  await sleep(500)
  const found = await js(`document.querySelector('main tbody')?.innerText ?? ''`)
  check(
    found.includes('Pieza Agotada Prueba') && /\bAgotada\s+(?!Prueba)/.test(found),
    'Partes la encuentra y dice que está agotada'
  )
  await shot('n5-agotada')
}
