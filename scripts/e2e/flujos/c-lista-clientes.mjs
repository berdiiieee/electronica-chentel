// Fase C: lista de notas (pestañas, conteos, buscador, tabla que trae más al bajar) y ficha del cliente
// (editar teléfono repetido, "Nueva nota para este cliente"). Usa `npm run db:seed`.
//   npm run e2e -- scripts/e2e/flujos/c-lista-clientes.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const click = async (text, scope = 'body') => {
    const r = await js(`(() => {
      const root = document.querySelector(${JSON.stringify(scope)})
      const els = [...(root?.querySelectorAll('button, a') ?? [])]
        .filter(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      if (!els.length) return 'NO ENCONTRADO'
      els[0].click(); return 'clic'
    })()`)
    if (r !== 'clic') throw new Error(`No se pudo dar clic en "${text}" (${scope}): ${r}`)
    await sleep(400)
  }
  const rows = () => js(`document.querySelectorAll('table[aria-label="Notas"] tbody tr').length`)

  await sleep(2000)
  // Más notas para probar que la tabla trae más al bajar: 55 notas nuevas por la API
  const fer = (await api('GET', '/clients?q=fernanda')).data[0]
  for (let i = 0; i < 55; i++) {
    const r = await api('POST', '/service-notes', {
      clientId: fer.id,
      items: [{ deviceType: 'tele', brand: 'LG', defect: `Prueba ${i}` }],
      sendWhatsApp: false
    })
    if (r.status !== 201) throw new Error('No se creó la nota de prueba: ' + JSON.stringify(r.data))
  }

  // 1. Pestañas con conteo
  // Entrar de nuevo a la lista (pantalla nueva, primera página de 50)
  await js(`location.hash = '#/clients'`)
  await sleep(800)
  await js(`sessionStorage.removeItem('chentel-notes-tab'); location.hash = '#/notes'`)
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length > 0`,
    'lista'
  )
  const counts = (await api('GET', '/service-notes/counts')).data
  check(
    await js(
      `document.querySelector('[role="tab"][aria-selected="true"]')?.innerText.startsWith('Todas')`
    ),
    'al entrar se ven "Todas"'
  )
  await click('En taller', '[role="tablist"]')
  await waitFor(
    `document.querySelector('[role="tablist"]').innerText.includes('En taller\\n${counts.pending}')`,
    'conteo de En taller'
  )
  check(true, `pestaña "En taller" con ${counts.pending}`)
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length === 50`,
    '50 renglones'
  )
  check(
    await js(`document.body.innerText.includes('Baja para ver más')`),
    'muestra 50 y "Baja para ver más" (ya no hay botón "Cargar más")'
  )
  // La tabla tiene alto fijo y su propio scroll: al bajar hasta el final trae las siguientes
  const box = `document.querySelector('table[aria-label="Notas"]').parentElement`
  check(
    await js(`(() => { const b = ${box}; return b.scrollHeight > b.clientHeight + 10 })()`),
    'la tabla hace scroll por dentro'
  )
  await js(`(() => { const b = ${box}; b.scrollTop = b.scrollHeight })()`)
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length > 50`,
    'trajo más al bajar'
  )
  check((await rows()) === counts.pending, `al bajar ya están las ${counts.pending}`)
  check(
    await js(`!document.body.innerText.includes('Baja para ver más')`),
    'ya no dice "Baja para ver más" al tener todas'
  )
  await shot('cl1-lista')

  // 2. Una recarga en vivo no pierde lo cargado
  await api('POST', '/service-notes', {
    clientId: fer.id,
    items: [{ deviceType: 'tele', brand: 'LG', defect: 'En vivo' }],
    sendWhatsApp: false
  })
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length === ${counts.pending + 1}`,
    'la nota nueva aparece sin perder lo cargado'
  )
  check(true, 'la recarga en vivo conserva lo ya cargado')

  // 2b. Si llega un cambio justo mientras se traen más, no se pierden (antes regresaba a 50)
  await click('Todas', '[role="tablist"]')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length === 50`,
    '50 en Todas'
  )
  await Promise.all([
    js(`(() => { const b = ${box}; b.scrollTop = b.scrollHeight })()`),
    api('POST', '/service-notes', {
      clientId: fer.id,
      items: [{ deviceType: 'tele', brand: 'LG', defect: 'Mientras baja' }],
      sendWhatsApp: false
    })
  ])
  const total = (await api('GET', '/service-notes/counts')).data.total
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length === ${total}`,
    `las ${total} en Todas`
  )
  await sleep(1500)
  check((await rows()) === total, `con un cambio a media carga siguen las ${total}`)

  // 3. Buscador: por ID con letra, y Enter con un solo resultado abre la nota
  await type('input[aria-label="Buscar notas"]', '1010-b')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length === 1`,
    'un resultado'
  )
  check(
    await js(`document.body.innerText.includes('ID-1010')`),
    'buscar "1010-b" encuentra ID-1010'
  )
  await shot('cl2-buscar')
  await key('Enter')
  await waitFor(
    `location.hash.startsWith('#/notes/') && !!document.querySelector('article')`,
    'detalle'
  )
  check(true, 'Enter con un solo resultado abre la nota')

  // 4. Clientes: ficha, teléfono repetido, nueva nota para este cliente
  await js(`location.hash = '#/clients'`)
  await waitFor(
    `document.querySelectorAll('table[aria-label="Clientes"] tbody tr').length > 0`,
    'clientes'
  )
  await shot('cl3-clientes')
  await type('input[aria-label="Buscar cliente"]', 'ricardo')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Clientes"] tbody tr').length === 1`,
    'uno'
  )
  await key('Enter')
  await waitFor(`!!document.querySelector('#c-phone')`, 'ficha')
  await js(`(() => {
    const el = document.querySelector('#c-phone')
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    set.call(el, '0000001001'); el.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(300)
  await click('Guardar cambios')
  await waitFor(`document.body.innerText.includes('Ese teléfono ya es de Fernanda')`, 'aviso')
  check(true, 'avisa que el teléfono ya es de otro cliente')
  await shot('cl4-ficha')
  await click('Deshacer cambios')
  // Los teléfonos se separan solos, y uno pegado con +52 o +1 queda en sus 10 dígitos
  await js(`(() => { const i = document.querySelector('#c-phone'); i.focus(); i.select() })()`)
  await cdp('Input.insertText', { text: '+52 000 005 5001' })
  await sleep(150)
  check(
    (await js(`document.querySelector('#c-phone').value`)) === '000 005 5001',
    'en la ficha, un teléfono pegado con +52 queda bien'
  )
  await click('Deshacer cambios')
  await click('Agregar otro número')
  const OTHER = 'input[aria-label="Otro número (10 dígitos)"]'
  await type(OTHER, '00000550')
  check(
    (await js(`document.querySelector('${OTHER}').value`)) === '000 005 50',
    'otro número también se separa solo'
  )
  await key('Escape')
  await js(`location.hash = '#/clients'`)
  await waitFor(`!!document.querySelector('input[aria-label="Buscar cliente"]')`, 'Clientes')
  await type('input[aria-label="Buscar cliente"]', 'Lidia Pérez 0000055003')
  await click('Nuevo cliente')
  await waitFor(`!!document.querySelector('#new-client-phone')`, 'Nuevo cliente')
  check(
    (await js(
      `[document.querySelector('#new-client-name').value, document.querySelector('#new-client-phone').value].join('|')`
    )) === 'Lidia Pérez|000 005 5003',
    'lo buscado pasa a Nuevo cliente: el nombre y el teléfono, cada uno en su campo'
  )
  await click('Guardar cliente', '[role="dialog"]')
  await waitFor(`document.querySelector('#c-name')?.value === 'Lidia Pérez'`, 'su ficha')
  check(true, 'y queda registrado')
  await js(`location.hash = '#/clients'`)
  await waitFor(`!!document.querySelector('input[aria-label="Buscar cliente"]')`, 'Clientes')
  await type('input[aria-label="Buscar cliente"]', 'ricardo')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Clientes"] tbody tr').length === 1`,
    'uno'
  )
  await key('Enter')
  await waitFor(`!!document.querySelector('#c-phone')`, 'ficha')
  await click('Nueva nota para este cliente')
  await waitFor(
    `document.querySelector('#client-name')?.value.startsWith('Ricardo Mendoza') && location.hash === '#/notes/new'`,
    'nota'
  )
  check(true, 'Nueva nota llega con el cliente ya elegido')
  await shot('cl5-nueva-nota-cliente')
}
