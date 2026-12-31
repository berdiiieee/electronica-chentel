// 1.1.0: la barra de pendientes de Notas (cada dato filtra la lista, el aviso
// chico una vez al día y "todo entregado") y el calendario en Notas, Vendidos e Historial.
// Usa los datos de `npm run db:seed` (PIN 1234).
//   E2E_DB=<base sembrada> node scripts/e2e/driver.mjs scripts/e2e/flujos/c-pendientes-calendario.mjs
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}
const DAY = 24 * 60 * 60 * 1000
const BAR = 'section[aria-label="Pendientes"]'

export default async ({ js, sleep, shot, key, type, api, waitFor, dataDir }) => {
  const sql = (q) => execFileSync('sqlite3', [path.join(dataDir, 'chentel.db'), q])
  /** Clic al que diga `text` (o lo tenga de aria-label) entre los `sel` */
  const click = async (sel, text) => {
    const ok = await js(`(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(sel)})]
        .find(e => !e.disabled && (e.innerText + ' ' + (e.ariaLabel ?? '')).includes(${JSON.stringify(text)}))
      el?.click(); return !!el
    })()`)
    if (!ok) throw new Error(`No se pudo dar clic en "${text}" (${sel})`)
    await sleep(350)
  }
  const bar = () => js(`document.querySelector('${BAR}')?.innerText.replace(/\\s+/g, ' ') ?? ''`)
  const barSays = (text) =>
    waitFor(
      `(document.querySelector('${BAR}')?.innerText.replace(/\\s+/g, ' ') ?? '').includes(${JSON.stringify(text)})`,
      `la barra: "${text}"`
    )
  const shows = async (wanted, what) => {
    const list = JSON.stringify([...wanted].sort())
    await waitFor(
      `JSON.stringify([...document.querySelectorAll('table[aria-label="Notas"] tbody tr')].map(r => r.cells[0].innerText.trim()).sort()) === ${JSON.stringify(list)}`,
      what
    )
    check(true, what)
  }
  const tabCount = (name) =>
    js(
      `Number([...document.querySelectorAll('[role="tab"]')].find(t => t.ariaLabel.startsWith('${name}'))?.ariaLabel.split(': ')[1])`
    )

  await sleep(1200)
  // Se guarda lo sembrado muy atrás, para que hoy solo haya lo de esta prueba
  const old = Date.now() - 200 * DAY
  sql(`UPDATE service_notes SET date = ${old} - ticket_seq, delivered_at = NULL`)

  const client = (await api('GET', '/clients?q=fernanda')).data[0]
  const make = async () =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        items: [{ deviceType: 'laptop', brand: 'HP', defect: 'No prende', estimatedCost: 150 }],
        sendWhatsApp: false
      })
    ).data
  const ready = (n) =>
    api('POST', `/service-notes/${n.id}/items/${n.items[0].id}/ready`, {
      finalCost: 500,
      sendWhatsApp: false
    })
  const repair = await make()
  const notify = await make()
  await ready(notify)
  const pickup = await make()
  await ready(pickup)
  const given = await make()
  await ready(given)
  await api('POST', `/service-notes/${given.id}/deliver`, { sendWhatsApp: false })
  const lastWeek = await make()
  sql(`UPDATE service_notes SET date = ${Date.now() - 7 * DAY} WHERE id = '${lastWeek.id}'`)
  sql(`UPDATE note_items SET notified_at = ${Date.now()} WHERE note_id = '${pickup.id}'`)

  // 1. La primera vez del día sale el aviso chico; en la segunda ya no
  await js(`localStorage.removeItem('chentel-pending-seen'); location.reload()`)
  await sleep(800)
  await barSays('Esta semana quedan 3 de 4 aparatos')
  const toastText = `[...document.querySelectorAll('[data-slot="toast"], [role="status"], li')].some(e => e.innerText.includes('Esta semana quedan 3 de 4 aparatos') && !e.closest('${BAR}'))`
  await waitFor(toastText, 'el aviso chico')
  check(true, 'la primera vez del día sale el aviso chico')
  await shot('barra')
  await key('F2')
  await waitFor(`location.hash === '#/notes/new'`, 'Nueva nota')
  await sleep(200)
  check(!(await js(toastText)), 'al pasar a Nueva nota se quita, para no estorbar')
  await js('history.back()')
  await sleep(300)
  await js('location.reload()')
  await sleep(800)
  await barSays('Esta semana quedan 3 de 4 aparatos')
  await sleep(500)
  check(!(await js(toastText)), 'la segunda vez ya no sale')

  // 2. Los datos y sus listas
  const text = await bar()
  for (const part of ['1 por reparar', '1 listo sin avisar', '1 no ha pasado'])
    check(text.includes(part), `la barra dice "${part}"`)
  await click(`${BAR} button`, 'por reparar')
  await shows([repair.ticketNumber], '"por reparar" enseña solo esa')
  await click(`${BAR} button`, 'sin avisar')
  await shows([notify.ticketNumber], '"sin avisar" enseña solo esa')
  await click(`${BAR} button`, 'no ha pasado')
  await shows([pickup.ticketNumber], '"no ha pasado" enseña solo esa')
  check((await tabCount('Todas')) === 1, 'las pestañas cuentan lo que se está viendo')
  await shot('filtro')

  // Al abrir la nota y regresar sigue el filtro
  await js(`document.querySelector('table[aria-label="Notas"] tbody tr').click()`)
  await waitFor(`location.hash.includes('${pickup.id}')`, 'la nota')
  await js('history.back()')
  await shows([pickup.ticketNumber], 'al regresar de la nota sigue el filtro')
  await click(`${BAR} button`, 'no ha pasado')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length > 5`,
    'todas'
  )
  check(true, 'otro clic lo quita')

  // El título de la barra: todo lo que falta
  await click(`${BAR} h2 button`, 'quedan 3 de 4')
  await shows(
    [repair.ticketNumber, notify.ticketNumber, pickup.ticketNumber],
    'el título enseña los 3 que faltan'
  )
  await click('nav a', 'Notas')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length > 5`,
    'todas'
  )
  check(true, 'por el menú empieza sin filtro')

  // 3. La semana pasada en la barra, con la flecha
  await click(`${BAR} button`, 'Semana anterior')
  await barSays('queda 1 de 1 aparato')
  check((await bar()).startsWith('Semana del '), 'la barra dice qué semana es')
  await js('location.reload()')
  await sleep(800)
  await barSays('Esta semana quedan 3 de 4 aparatos')
  check(true, 'al volver a abrir el programa está en esta semana')

  // 4. Fecha en Notas
  await click('button', 'Fecha de las notas')
  await shot('calendario')
  await click('[role="dialog"] [role="radio"]', 'Hoy')
  await shows(
    [repair, notify, pickup, given].map((n) => n.ticketNumber),
    '"Hoy" enseña lo que se recibió hoy'
  )
  check((await tabCount('Entregados')) === 1, 'y las pestañas cuentan con esa fecha')
  await click('button', 'Día anterior')
  await waitFor(`document.body.innerText.includes('No hay notas así')`, 'ayer no hay')
  check(
    await js(
      `[...document.querySelectorAll('button')].filter(b => b.ariaLabel === 'Día siguiente').some(b => !b.disabled)`
    ),
    'desde ayer se puede ir al siguiente'
  )
  await click('button', 'Día siguiente')
  await shows(
    [repair, notify, pickup, given].map((n) => n.ticketNumber),
    'y vuelve a hoy'
  )
  await type('main input[aria-label="Buscar notas"]', lastWeek.ticketNumber)
  await waitFor(`document.body.innerText.includes('Buscando “${lastWeek.ticketNumber}”')`, 'busca')
  await shows([lastWeek.ticketNumber], 'al buscar se busca en todas las fechas')
  await click('button', 'Quitar búsqueda')
  await shows(
    [repair, notify, pickup, given].map((n) => n.ticketNumber),
    'y al quitar la búsqueda sigue la fecha'
  )
  await click('main button', 'Quitar')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Notas"] tbody tr').length > 5`,
    'todas'
  )

  // Con el teclado: no hay fechas futuras
  await click('button', 'Fecha de las notas')
  await click('[role="dialog"] [role="radio"]', 'Día')
  const future = await js(
    `[...document.querySelectorAll('[role="dialog"] button[aria-pressed]')].filter(b => !b.disabled).length`
  )
  check(future > 0 && future <= 42, 'el calendario solo deja escoger hasta hoy')
  check(
    await js(
      `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.ariaLabel === 'Mes siguiente').disabled`
    ),
    'y no deja pasar al mes que sigue'
  )
  await key('Escape')
  await sleep(200)

  // 5. Todo entregado
  for (const n of [repair, notify, pickup])
    await api('POST', `/service-notes/${n.id}/deliver`, { sendWhatsApp: false })
  await barSays('Esta semana: todo entregado')
  check(true, 'todo entregado')
  await shot('todo-entregado')

  // 6. Vendidos por fecha
  const product = (
    await api('POST', '/products', {
      description: 'Laptop de prueba para vender',
      quantity: 3,
      purchasePrice: 100,
      status: 'for_sale'
    })
  ).data
  await api('POST', `/products/${product.id}/sell`, { quantity: 1, unitPrice: 400 })
  await js(`localStorage.setItem('chentel-products-tab', 'sold')`)
  await key('F5')
  await waitFor(`!!document.querySelector('button[aria-label="Fecha de las ventas"]')`, 'Vendidos')
  await click('button', 'Fecha de las ventas')
  await click('[role="dialog"] [role="radio"]', 'Hoy')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Productos"] tbody tr').length === 1 && document.body.innerText.includes('1 vendido por $400.00')`,
    'lo de hoy'
  )
  check(true, 'Vendidos de hoy: también el lote del que se vendió una parte, y cuánto fue')
  await shot('vendidos')

  // 7. Historial por fecha
  await js(`location.hash = '#/settings'`)
  await sleep(500)
  await click('button', 'Abrir con PIN')
  await waitFor(`!!document.querySelector('[role="dialog"]')`, 'el teclado del PIN')
  for (const digit of '1234') await key(digit)
  await waitFor(
    `[...document.querySelectorAll('nav button')].some(b => b.innerText.includes('Historial'))`,
    'las secciones del encargado'
  )
  await click('nav button', 'Historial')
  await waitFor(`!!document.querySelector('button[aria-label="Fecha del historial"]')`, 'Historial')
  await click('button', 'Fecha del historial')
  await click('[role="dialog"] [role="radio"]', 'Hoy')
  await waitFor(
    `document.querySelectorAll('table[aria-label="Historial"] tbody tr').length > 0`,
    'hoy'
  )
  await click('button', 'Día anterior')
  await waitFor(`document.body.innerText.includes('No pasó nada en esa fecha')`, 'ayer')
  check(true, 'el Historial se filtra por fecha')
  await shot('historial')
}
