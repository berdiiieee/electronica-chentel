// 1.0.3: al recibir, "¿Dejó algo más?" (un campo con lo común del aparato) y anticipo → salen
// en la nota y en el WhatsApp → al entregar, el precio de cada uno y se descuenta el anticipo →
// recordatorio a mano (aviso en Notas y en el menú) → "Se quedó en el taller" pasa a Mis
// productos (A partes) → Configuración por secciones: lo del encargado solo con PIN.
// Usa los datos de `npm run db:seed` (cliente Fernanda, técnico Roberto, PIN 1234).
//   E2E_DB=/ruta/sembrada/chentel.db npm run e2e -- scripts/e2e/flujos/c-anticipo-recordatorios.mjs
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}
const DAY = 24 * 60 * 60 * 1000

export default async ({ js, sleep, shot, type, key, api, waitFor, dataDir }) => {
  /** Clic al botón con ese texto dentro de `scope` (por defecto, toda la página) */
  const click = async (text, scope = 'body') => {
    const r = await js(`(() => {
      const root = [...document.querySelectorAll(${JSON.stringify(scope)})].at(-1)
      if (!root) return 'SIN ' + ${JSON.stringify(scope)}
      const els = [...root.querySelectorAll('button, a')]
        .filter(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      if (!els.length) return 'NO ENCONTRADO'
      els[0].click(); return 'clic'
    })()`)
    if (r !== 'clic') throw new Error(`No se pudo dar clic en "${text}" (${scope}): ${r}`)
    await sleep(350)
  }
  const text = () => js('document.body.innerText')
  const dialog = '[role="dialog"]'
  /** "Más" de la nota (menú de Radix: se abre con teclado) */
  const openNoteMenu = async () => {
    await js(
      `[...document.querySelectorAll('section button')].find(b => b.textContent.includes('Más')).focus()`
    )
    await key('Enter')
    await sleep(400)
  }
  /** Cambia la base directo (la app la tiene abierta; SQLite lo permite) */
  const sql = (q) => execFileSync('sqlite3', [path.join(dataDir, 'chentel.db'), q])

  await sleep(2000)
  await js(`location.hash = '#/notes/new'`)
  await sleep(1200)

  // 1. Nueva nota: aparato, lo que dejó y anticipo
  await type('input[aria-label="Buscar cliente por nombre o teléfono"]', 'fernanda')
  await sleep(900)
  await key('Enter')
  await sleep(400)
  await type('input[aria-label="Tipo de aparato"]', 'tv')
  await key('Enter')
  await sleep(500)
  await type('[id$="-brand"]', 'LG')
  await key('Enter')
  await type('[id$="-defect"]', 'No enciende')
  await key('Enter')
  // "¿Dejó algo más?": al entrar al campo salen las sugerencias de una TV
  const acc = '[id$="-accessories"]'
  await js(`document.querySelector('${acc}').focus()`)
  await waitFor(`document.querySelectorAll('[role="option"]').length > 0`, 'sugerencias de la TV')
  const options = await js(
    `[...document.querySelectorAll('[role="option"]')].map(o => o.textContent.trim())`
  )
  check(
    options.includes('Control') && options.includes('Base') && options.includes('Patas'),
    `sugiere lo común de una TV (${options.join(', ')})`
  )
  check(
    (await text()).includes('Lo más común con este aparato'),
    'la lista dice que es lo más común con este aparato'
  )
  await shot('r0-sugerencias')
  // Con el ratón (se elige con mousedown, para no perder el foco)
  await js(
    `[...document.querySelectorAll('[role="option"]')].find(o => o.textContent.trim() === 'Control').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`
  )
  await sleep(200)
  check(
    !(
      await js(`[...document.querySelectorAll('[role="option"]')].map(o => o.textContent.trim())`)
    ).includes('Control'),
    'lo que ya se eligió no se vuelve a ofrecer'
  )
  // Con el teclado: "ba" → ↓ → Enter
  await type(acc, 'ba')
  await key('ArrowDown')
  await key('Enter')
  await type(acc, '2 tornillos')
  await js(`document.querySelector('${acc}').blur()`)
  await sleep(200)
  check(
    (await js(`document.querySelector('${acc}').value`)) === 'Control, Base, 2 tornillos',
    'el campo queda "Control, Base, 2 tornillos" (elegido y escrito)'
  )
  check(
    !(await js(`!!document.querySelector('[role="group"][aria-label="Lo que dejó"]')`)),
    'ya no hay botones de accesorios'
  )
  await type('#note-deposit', '200')
  check(
    (await text()).includes('Se le descuentan $200.00 al entregar.'),
    'explica que el anticipo se descuenta al entregar'
  )
  await click('Roberto')
  await js(`document.querySelector('#note-deposit').scrollIntoView({ block: 'center' })`)
  await shot('r1-nueva-nota')
  await key('Enter', 2 /* Ctrl+Enter guarda */)
  await waitFor(`document.body.innerText.includes('Nota guardada')`, 'nota guardada')
  const saved = await text()
  check(
    saved.includes('Dejó: Control, Base, 2 tornillos') && saved.includes('Anticipo: $200.00'),
    'la pantalla de guardada muestra lo que dejó y el anticipo'
  )
  await shot('r2-guardada')

  // 2. En la nota y en el WhatsApp de recibido
  await click('Ver la nota')
  await waitFor(`document.body.innerText.includes('Anticipo: $200.00')`, 'anticipo en la nota')
  const noteId = await js(`location.hash.split('/').at(-1)`)
  check((await text()).includes('Dejó con el aparato'), 'la tarjeta dice lo que dejó')
  let note = (await api('GET', `/service-notes/${noteId}`)).data
  const received = note.whatsappMessages.at(-1)?.message ?? ''
  check(
    received.includes('DEJÓ: Control, Base, 2 tornillos') && received.includes('ANTICIPO: $200.00'),
    'el WhatsApp de recibido dice lo que dejó y el anticipo'
  )

  // 3. Listo con su costo y entregar: se descuenta el anticipo
  await click('Marcar como listo', 'article')
  await waitFor(`!!document.querySelector('#ready-cost')`, 'diálogo de listo')
  await type('#ready-cost', '850')
  await click('Marcar como listo', dialog)
  await waitFor(`document.body.innerText.includes('listo para entregar')`, 'quedó listo')
  await sleep(600)
  await click('Entregar', 'article')
  await waitFor(`document.body.innerText.includes('A cobrar')`, 'diálogo de entregar')
  const itemId = note.items[0].id
  const price = `#deliver-price-${itemId}`
  check(
    (await js(`document.querySelector('${price}')?.value`)) === '850',
    'el precio ya viene: $850'
  )
  let deliver = await js(`document.querySelector('[role="dialog"]').innerText`)
  check(
    deliver.includes('Total $850.00 − anticipo $200.00') && deliver.includes('A cobrar: $650.00'),
    'al entregar: total menos anticipo, a cobrar $650.00'
  )
  check(
    deliver.includes('Dejó: Control, Base, 2 tornillos') && !deliver.includes('Entrégale también'),
    'el renglón dice lo que dejó, sin aviso aparte'
  )
  // El precio se puede cambiar ahí mismo y cambia lo que se cobra
  await js(`document.querySelector('${price}').select()`)
  await type(price, '900')
  await sleep(200)
  deliver = await js(`document.querySelector('[role="dialog"]').innerText`)
  check(deliver.includes('A cobrar: $700.00'), 'con $900 de precio, a cobrar $700.00')
  await shot('r3-entregar')
  await click('Entregar', `${dialog} [data-slot="dialog-footer"], ${dialog}`)
  await waitFor(
    `document.body.innerText.includes('Se descontó el anticipo de $200.00')`,
    'aviso del anticipo descontado'
  )
  check(true, 'avisa que se descontó el anticipo')
  note = (await api('GET', `/service-notes/${noteId}`)).data
  check(!!note.depositUsedAt, 'el anticipo quedó como usado')
  check(Number(note.items[0].finalCost) === 900, 'se guardó el precio que se cobró ($900)')

  // 4. Recordatorio a mano: una laptop lista hace 10 días
  const second = await api('POST', '/service-notes', {
    clientId: note.clientId,
    items: [{ deviceType: 'Laptop', brand: 'HP', defect: 'No carga', accessories: 'Cargador' }],
    sendWhatsApp: false
  })
  check(second.status === 201, `segunda nota (${second.data.ticketNumber})`)
  const n2 = second.data
  const item2 = n2.items[0].id
  await api('POST', `/service-notes/${n2.id}/items/${item2}/ready`, {
    finalCost: 500,
    sendWhatsApp: true
  })
  const tenDaysAgo = Date.now() - 10 * DAY
  sql(
    `UPDATE note_items SET ready_at = ${tenDaysAgo}, notified_at = ${tenDaysAgo} WHERE id = '${item2}'`
  )
  // Cualquier cambio avisa a las pantallas (el menú vuelve a contar)
  await api('PUT', `/service-notes/${n2.id}/deposit`, { deposit: null })
  await js(`location.hash = '#/notes'`)
  await waitFor(
    `document.body.innerText.includes('no ha pasado por su equipo') || document.body.innerText.includes('no han pasado por su equipo')`,
    'aviso de recordatorios en Notas'
  )
  check(true, 'Notas avisa que hay a quién recordarle')
  await waitFor(
    `!!document.querySelector('button[aria-label^="Recordatorios:"]')`,
    'aviso en el menú'
  )
  check(true, 'el menú (Notas) muestra la campana con el número')
  await shot('r4-aviso')
  await click('Ver y mandar recordatorio')
  await waitFor(
    `document.querySelector('[role="dialog"]')?.innerText.includes(${JSON.stringify(n2.ticketNumber)})`,
    'la nota en la lista de recordatorios'
  )
  const row = `[role="dialog"] li:has(a[href$="${n2.id}"])`
  check(
    (await js(`document.querySelector(${JSON.stringify(row)})?.innerText ?? ''`)).includes(
      'Listo desde hace 10 días'
    ),
    'dice desde cuándo está listo'
  )
  await shot('r5-recordatorios')
  await click('Mandar recordatorio', row)
  await waitFor(
    `document.querySelector(${JSON.stringify(row)})?.innerText.includes('En camino')`,
    'recordatorio en camino'
  )
  const after = (await api('GET', `/service-notes/${n2.id}`)).data
  check(after.items[0].reminderCount === 1, 'se guardó el recordatorio (1)')
  check(
    after.whatsappMessages.some((m) => m.message.includes('te recordamos')),
    'el WhatsApp del recordatorio va en camino'
  )
  await click('Cerrar', dialog)
  await sleep(500)

  // 5. No lo recogió: se queda en el taller → Mis productos (A partes)
  await js(`location.hash = '#/notes/${n2.id}'`)
  await waitFor(`document.body.innerText.includes('Último recordatorio el')`, 'nota 2')
  check(true, 'la tarjeta dice cuándo se le recordó')
  await js(
    `[...document.querySelectorAll('article button')].find(b => b.textContent.includes('Más')).focus()`
  )
  await key('Enter')
  await sleep(400)
  await js(
    `[...document.querySelectorAll('[role="menuitem"]')].find(e => e.textContent.includes('No lo recogieron'))?.click()`
  )
  await waitFor(`document.body.innerText.includes('se quedó en el taller?')`, 'diálogo')
  await click('No contesta', dialog)
  await shot('r6-se-quedo')
  await click('Se quedó en el taller', `${dialog} [data-slot="dialog-footer"], ${dialog}`)
  await waitFor(`document.body.innerText.includes('Está en Mis productos')`, 'aviso con liga')
  const kept = (await api('GET', `/service-notes/${n2.id}`)).data
  check(kept.items[0].status === 'abandoned', 'el aparato quedó "Se quedó en el taller"')
  check((await text()).includes('No lo recogieron: se quedó en el taller'), 'la tarjeta lo dice')
  await click('Ver en Mis productos')
  await waitFor(`location.hash === '#/products'`, 'Mis productos')
  await sleep(1200)
  check(
    (
      await js(`document.querySelector('[role="tab"][aria-selected="true"]')?.innerText ?? ''`)
    ).includes('A partes'),
    'abre Mis productos en "A partes"'
  )
  check((await text()).includes('Laptop HP'), 'la laptop está en "A partes"')
  await shot('r7-a-partes')

  // 6. Configuración: sin PIN solo lo de esta PC; con PIN, lo del encargado
  await api('POST', '/admin/lock')
  await js(`location.hash = '#/settings'`)
  await waitFor(`document.body.innerText.includes('Abrir con PIN')`, 'configuración cerrada')
  const closed = await js(
    `document.querySelector('nav[aria-label="Secciones de configuración"]').innerText`
  )
  check(
    !closed.includes('Técnicos') && !closed.includes('Mensajes de WhatsApp'),
    'sin PIN no se ven Técnicos ni Mensajes'
  )
  await shot('r8-config-sin-pin')
  await click('Abrir con PIN', 'nav')
  await waitFor(`document.body.innerText.includes('PIN del encargado')`, 'teclado del PIN')
  for (const d of '1234') await key(d)
  await waitFor(`document.body.innerText.includes('se cierra en')`, 'abierto')
  await click('Recordatorios', 'nav')
  await waitFor(`document.body.innerText.includes('Sugerir recordatorio a los')`, 'recordatorios')
  await js(`document.querySelector('#remind-days').select()`)
  await type('#remind-days', '10')
  await click('Guardar', 'main section')
  await waitFor(`document.body.innerText.includes('Configuración guardada')`, 'guardado')
  const settings = (await api('GET', '/settings')).data
  check(settings.reminderDays === 10, 'se guardaron 10 días para recordar')
  check(!('accessoryOptions' in settings), 'ya no hay botones de accesorios en Configuración')
  await shot('r9-recordatorios')
  await click('Mensajes de WhatsApp', 'nav')
  await waitFor(`document.body.innerText.includes('Recordatorio para que pase')`, 'mensajes')
  // Cada mensaje es un renglón que se abre
  await click('Recordatorio para que pase', 'main')
  await waitFor(`!!document.querySelector('#templateReminder')`, 'mensaje del recordatorio')
  check(
    (await text()).includes('te espera en el taller desde el 20/12/2026'),
    'el ejemplo del recordatorio se ve como le llega'
  )
  await js(`document.querySelector('#templateReminder').scrollIntoView({ block: 'center' })`)
  await shot('r10-mensaje-recordatorio')
  await click('Bloquear', 'nav')
  await waitFor(`document.body.innerText.includes('Es una opción del encargado')`, 'se cerró')
  check(true, 'al cerrar, la sección del encargado pide el PIN otra vez')
}
