// Nueva nota → Cliente: Nombre y Teléfono siempre a la vista (decisión del usuario, 23 dic 2026).
// Los dos sugieren a los clientes registrados; al elegir uno se pone su teléfono, y se puede
// cambiar a mano. Si el teléfono es de otro cliente, se avisa y se deja seguir.
// Usa los datos de `npm run db:seed` (técnico Roberto) y teléfonos imposibles (000…).
//   npm run e2e -- scripts/e2e/flujos/c-cliente-nota.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

const NAME = '#client-name'
const PHONE = '#client-phone'
const SAVED = `document.body.innerText.includes('Nota guardada')`

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const value = (selector) => js(`document.querySelector('${selector}').value`)
  const text = () => js(`document.body.innerText`)
  const says = (what) => `document.body.innerText.includes(${JSON.stringify(what)})`
  const focused = () =>
    js(`document.activeElement.id || document.activeElement.getAttribute('aria-label')`)
  const options = () =>
    js(
      `[...document.querySelectorAll('[role="option"]')].map(o => o.innerText.replace(/\\s+/g, ' '))`
    )
  /** Escribe en un campo borrando lo que tenía */
  const retype = async (selector, what) => {
    await js(`(() => { const i = document.querySelector('${selector}'); i.focus(); i.select() })()`)
    await cdp('Input.insertText', { text: what })
    await sleep(100)
  }
  const click = async (label, scope = 'body') => {
    const r = await js(`(() => {
      const b = [...document.querySelector('${scope}').querySelectorAll('button, a')]
        .find(e => e.textContent.trim().includes(${JSON.stringify(label)}) && !e.disabled)
      b?.click()
      return !!b
    })()`)
    if (!r) throw new Error(`No se pudo dar clic en "${label}"`)
    await sleep(300)
  }
  const newNote = async () => {
    await js(`location.hash = '#/notes/new'`)
    await waitFor(`!!document.querySelector('${NAME}')`, 'Nueva nota')
    await sleep(300)
  }
  /** Llena el aparato (el cursor ya está ahí) y guarda */
  const saveNote = async () => {
    check((await focused()) === 'Tipo de aparato', 'el cursor pasa solo al aparato')
    await cdp('Input.insertText', { text: 'laptop' })
    await sleep(200)
    await key('Enter')
    await sleep(500)
    await type('[id$="-brand"]', 'HP')
    await key('Enter')
    await type('[id$="-defect"]', 'No enciende')
    await key('Enter')
    await click('Roberto')
    await key('Enter', 2 /* Ctrl+Enter guarda */)
    await waitFor(SAVED, 'nota guardada')
    return text()
  }
  const notesOf = async (clientId) =>
    (await api('GET', `/service-notes?clientId=${clientId}&limit=50`)).data.notes
  const client = async (id) => (await api('GET', `/clients/${id}`)).data

  await sleep(1200)
  const maria = (await api('POST', '/clients', { name: 'Marisa Prado Luna', phone: '0000030001' }))
    .data
  await api('POST', '/clients', { name: 'Marisa Prado Luna', phone: '0000030005' })

  // 1. Registrado: se encuentra por el nombre y se le pone su teléfono
  await newNote()
  check((await focused()) === 'client-name', 'empieza en el nombre')
  check(await js(`!!document.querySelector('${PHONE}')`), 'el teléfono sale desde el principio')
  await type(NAME, 'prado mar')
  await waitFor(`document.querySelectorAll('[role="option"]').length === 2`, 'sale en la lista')
  await shot('cliente-1-lista')
  await key('Enter')
  check(
    (await focused()) === 'client-phone' && (await value(PHONE)) === '',
    'Enter no elige a nadie que solo se llama parecido: pasa al teléfono'
  )
  await js(`document.querySelector('${NAME}').focus()`)
  await waitFor(`document.querySelectorAll('[role="option"]').length === 2`, 'otra vez la lista')
  const at = (await options()).findIndex((o) => o.includes('000 003 0001'))
  for (let i = 0; i <= at; i++) await key('ArrowDown')
  await key('Enter')
  check((await value(NAME)) === 'Marisa Prado Luna', 'al elegirlo se pone su nombre completo')
  check((await value(PHONE)) === '000 003 0001', 'y el teléfono que tiene registrado')
  await waitFor(says('Cliente registrado.'), 'dice que es un cliente registrado')

  // 2. Con otro número escrito a mano: se guardan los dos
  await retype(PHONE, '0000030002')
  await waitFor(says('Nuevo: se guarda junto con 000 003 0001'), 'dice que se guardan los dos')
  await shot('cliente-2-numero-nuevo')
  await key('Enter')
  let saved = await saveNote()
  check(saved.includes('000 003 0002'), 'el aviso de esta nota va al número nuevo')
  let record = await client(maria.id)
  check(
    record.phone === '0000030001' && record.phones.map((p) => p.phone).join() === '0000030002',
    'en su ficha quedan los dos'
  )
  await key('Enter', 2)
  await sleep(500)
  check((await notesOf(maria.id)).length === 1, 'otro Ctrl+Enter no la guarda dos veces')
  await click('Nueva nota', 'nav, aside')
  await waitFor(`!!document.querySelector('${NAME}')`, 'otra nota (con el botón del menú)')
  check((await value(NAME)) === '' && (await value(PHONE)) === '', 'empieza vacía')
  check((await focused()) === 'client-name', 'con el cursor en el nombre')
  await type(PHONE, '30002')
  await waitFor(`document.querySelectorAll('[role="option"]').length === 1`, 'por su teléfono')
  await key('Enter')
  check(
    (await value(NAME)) === 'Marisa Prado Luna',
    'el teléfono también sugiere, y pone el nombre'
  )
  check((await value(PHONE)) === '000 003 0002', 'sale el último número que se usó')
  await waitFor(says('Ya tiene 1 equipo aquí'), 'avisa que ya tiene un equipo aquí')
  await js(`document.querySelector('${PHONE}').focus()`)
  await waitFor(`document.querySelectorAll('[role="option"]').length === 2`, 'sus dos números')
  await shot('cliente-3-sus-numeros')
  await key('ArrowDown')
  await key('Enter')
  check((await value(PHONE)) === '000 003 0001', 'y se puede elegir el otro')

  // 3. Cambiar el nombre es cambiar de cliente: no se queda el teléfono de la anterior
  await retype(NAME, 'Tomás Rivas Nuevo')
  check(
    (await value(PHONE)) === '',
    'al escribir otro nombre se quita el teléfono que se puso solo'
  )
  await key('Enter')
  check((await focused()) === 'client-phone', 'Enter pasa al teléfono')

  // 4. Corregir un dígito de en medio: el cursor se queda ahí
  await type(PHONE, '0000499')
  const caret = () => js(`document.querySelector('${PHONE}').selectionStart`)
  check((await value(PHONE)) === '000 049 9', 'los números se separan solos')
  for (let i = 0; i < 3; i++) await key('ArrowLeft')
  await key('Backspace')
  check(
    (await value(PHONE)) === '000 099' && (await caret()) === 5,
    `borrar en medio deja el cursor ahí (${await value(PHONE)}, ${await caret()})`
  )
  await cdp('Input.insertText', { text: '7' })
  await sleep(100)
  check(
    (await value(PHONE)) === '000 079 9' && (await caret()) === 6,
    `lo que se escribe entra donde se borró (${await value(PHONE)}, ${await caret()})`
  )
  await key('Delete')
  check((await value(PHONE)) === '000 079', 'Supr borra el que sigue')
  await retype(PHONE, '+52 1 000 004 0001')
  check((await value(PHONE)) === '000 004 0001', 'pegado con +52 quedan sus 10 dígitos')

  // 5. Nuevo: se registra junto con la nota
  await waitFor(says('Cliente nuevo: se registra al guardar la nota.'), 'dice que es nuevo')
  await key('Enter')
  saved = await saveNote()
  check(
    saved.includes('Tomás Rivas Nuevo') && saved.includes('000 004 0001'),
    'la nota sale con el cliente nuevo y su teléfono'
  )
  await shot('cliente-4-guardada')

  // 6. Con el teléfono de otro cliente: avisa de quién es y deja seguir
  await click('Nueva nota', 'main')
  await waitFor(`!!document.querySelector('${NAME}')`, 'otra nota')
  await type(NAME, 'Beto Luna')
  await key('Enter')
  await type(PHONE, '0000030001')
  await waitFor(says('Este teléfono es de Marisa Prado Luna.'), 'dice de quién es')
  check(
    (await text()).includes('La nota queda a nombre de Beto Luna, en la ficha de Marisa'),
    'y cómo va a quedar'
  )
  await shot('cliente-5-telefono-de-otro')
  await js(`document.querySelector('${PHONE}').focus()`)
  await key('Enter')
  saved = await saveNote()
  check(saved.includes('Beto Luna'), 'la nota queda a nombre de quien vino')
  const [last] = await notesOf(maria.id)
  check(last.clientName === 'Beto Luna', 'en la ficha del dueño del teléfono')
  record = await client(maria.id)
  check(record.name === 'Marisa Prado Luna', 'y el dueño se sigue llamando igual')

  // 7. Lo registran en la otra PC mientras se llena: no se pierde nada, avisa y se vuelve a guardar
  await click('Nueva nota', 'main')
  await waitFor(`!!document.querySelector('${NAME}')`, 'otra nota')
  await type(NAME, 'Hugo Salas')
  await key('Enter')
  await type(PHONE, '0000040007')
  await sleep(700)
  await api('POST', '/clients', { name: 'Elena Salas', phone: '0000040007' })
  await key('Enter')
  await cdp('Input.insertText', { text: 'laptop' })
  await sleep(200)
  await key('Enter')
  await sleep(500)
  await type('[id$="-brand"]', 'HP')
  await key('Enter')
  await type('[id$="-defect"]', 'No enciende')
  await key('Enter')
  await key('Enter', 2)
  await waitFor(says('Este teléfono es de Elena Salas.'), 'avisa que ya es de alguien')
  check((await text()).includes('vuelve a guardar'), 'dice qué hacer')
  check((await value(NAME)) === 'Hugo Salas', 'lo escrito sigue ahí')
  await shot('cliente-6-registrado-en-la-otra-pc')
  await sleep(500) // lo que se tarda en leerlo: dos toques seguidos cuentan como uno (pressMain)
  await key('Enter', 2)
  await waitFor(SAVED, 'se guarda la segunda vez')

  // 8. Cambiar el número desde la nota
  await click('Ver la nota')
  await waitFor(says('Cambiar número'), 'la nota')
  check((await text()).includes('Hugo Salas'), 'la nota enseña a quien vino')
  await click('Cambiar número')
  await waitFor(`!!document.querySelector('[role="dialog"] ${PHONE}')`, 'la ventana')
  check((await value(PHONE)) === '000 004 0007', 'trae el que tiene ahora')
  await retype(PHONE, '0000040008')
  await sleep(400)
  await shot('cliente-7-cambiar-numero')
  await key('Enter')
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'se guardó')
  check((await text()).includes('000 004 0008'), 'los avisos van al nuevo')

  // 9. "Nueva nota" desde su ficha: ya elegido y con el cursor en el aparato
  await js(`location.hash = '#/clients/${maria.id}'`)
  await waitFor(says('Nueva nota para este cliente'), 'su ficha')
  await click('Nueva nota para este cliente')
  await waitFor(
    `document.querySelector('${NAME}')?.value === 'Marisa Prado Luna'`,
    'llega con el cliente'
  )
  await sleep(300)
  check((await value(PHONE)) === '000 003 0001', 'y su último teléfono')
  check((await focused()) === 'Tipo de aparato', 'con el cursor en el aparato')
  await js(`location.hash = '#/notes'`)
  await sleep(300)
  await js(
    `[...document.querySelectorAll('[role="alertdialog"] button, [role="dialog"] button')].find(b => b.textContent.includes('salir sin guardar'))?.click()`
  )

  // 10. El buscador de Notas, igual que el de Clientes: palabras en cualquier orden
  const SEARCH = 'input[aria-label="Buscar notas"]'
  await waitFor(`!!document.querySelector('${SEARCH}')`, 'Notas')
  const rows = () =>
    js(
      `[...document.querySelectorAll('table[aria-label="Notas"] tbody tr')].map(r => r.innerText.replace(/\\s+/g, ' '))`
    )
  const find = async (query, count, msg) => {
    await retype(SEARCH, query)
    await waitFor(
      `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length === ${count}`,
      `${count} con "${query}"`
    )
    await sleep(300)
    check((await rows()).length === count, msg)
  }
  await find('luna beto', 2, 'nombre y apellido al revés: la suya y la de la ficha donde quedó')
  await find('laptop tomas rivas', 1, 'el aparato y el cliente')
  await find('000 004 0008', 1, 'el teléfono con espacios')
  await shot('cliente-8-buscar-notas')
}
