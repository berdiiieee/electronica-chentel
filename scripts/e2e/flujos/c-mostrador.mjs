// Mostrador más rápido: entregar desde la lista, deshacer lo que se marca, poner al corriente varias
// de "+90 días" y la etiqueta que sale sola al guardar. Nunca se manda ni se imprime nada de verdad.
//   E2E_DB=<base con varias notas de más de 90 días sin entregar> node scripts/e2e/driver.mjs scripts/e2e/flujos/c-mostrador.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor }) => {
  const front = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].at(-1)`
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
  const closed = () => waitFor(`!document.querySelector('[role="dialog"]')`, 'se cerró la ventana')
  const load = async (n) => (await api('GET', `/service-notes/${n.id}`)).data
  const tab = async (value) => {
    await js(`[...document.querySelectorAll('[role="tab"]')][${value}].click()`)
    await sleep(900)
  }
  const row = (n) =>
    `[...document.querySelectorAll('tbody tr')].find(r => r.innerText.includes('${n.ticketNumber}'))`
  const footer = `${front}.querySelector('[data-slot="dialog-footer"]')`
  const goNotes = async () => {
    await js(`sessionStorage.setItem('chentel-notes-tab', 'all'); location.hash = '#/settings'`)
    await sleep(400)
    await js(`location.hash = '#/notes'`)
    await waitFor(`!!document.querySelector('tbody tr')`, 'la lista')
    await js(`document.querySelector('[aria-label="Borrar búsqueda"]')?.click()`)
    await sleep(700)
  }

  await sleep(1500)
  const client = (await api('GET', '/clients?q=fernanda')).data[0]
  const make = async (items = [{}], extra = {}) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        items: items.map((i) => ({
          deviceType: 'laptop',
          brand: 'HP',
          defect: 'No prende',
          ...i
        })),
        sendWhatsApp: false,
        ...extra
      })
    ).data

  // 1. Entregar desde el renglón de "Listos"
  const a = await make()
  await api('POST', `/service-notes/${a.id}/items/${a.items[0].id}/ready`, { finalCost: 850 })
  await goNotes()
  check(!(await js(`${row(a)}.innerText.includes('Entregar\\n')`)), 'en "Todas" no hay botones')
  await tab(2)
  await waitFor(`!!${row(a)}?.querySelector('button')`, 'su botón')
  await shot('m1-listos')
  await click('Entregar', row(a))
  await opened('Entregar al cliente')
  check((await js('location.hash')) === '#/notes', 'no se sale de la lista')
  check((await js(`document.activeElement.value`)) === '850', 'el cursor está en el precio')
  await shot('m2-entregar')
  await click('Entregar', footer)
  await closed()
  await see('Entregado: ' + a.ticketNumber)
  await waitFor(`!${row(a)}`, 'el renglón se va de Listos')
  await shot('m3-entregado')
  await click('Deshacer')
  await see('ya no aparece como entregado')
  await waitFor(`!!${row(a)}`, 'y regresa con Deshacer')
  check((await load(a)).status === 'completed', 'sigue lista')

  // …y al buscar por nombre
  await type('input[aria-label="Buscar notas"]', a.ticketNumber)
  await waitFor(
    `document.querySelectorAll('tbody tr').length === 1 && !!${row(a)}?.querySelector('button')`,
    'al buscar también se puede entregar'
  )
  await shot('m4-buscar')
  await js(`${row(a)}.querySelector('button').focus()`)
  await key('Enter')
  await opened('Entregar al cliente')
  check((await js('location.hash')) === '#/notes', 'con Enter en el botón no se abre la nota')
  await click('Cancelar', footer)
  await closed()

  // 2. Deshacer "listo" y la Papelera
  const b = await make()
  await js(`location.hash = '#/notes/${b.id}'`)
  await see(b.ticketNumber)
  await sleep(500)
  await click('Marcar como listo')
  await opened('listo')
  await js(`${front}.querySelector('[role="radio"]')?.click()`)
  await sleep(300)
  await shot('m5a-listo')
  await click('Marcar como listo', footer)
  await closed()
  await see('listo para entregar')
  await shot('m5-listo')
  await click('Deshacer')
  await see('volvió a como estaba')
  check((await load(b)).items[0].status === 'pending', 'vuelve al taller')
  await waitFor(
    `document.querySelector('article').innerText.includes('Marcar como listo')`,
    'la tarjeta se actualiza sola'
  )
  await js(
    `[...document.querySelectorAll('main button')].find(x => x.textContent.trim() === 'Más').focus()`
  )
  await key('Enter')
  await sleep(300)
  await click('Mandar la nota a la Papelera')
  await opened('a la Papelera?')
  await click('Mandar a la Papelera', front)
  await see('se mandó a la Papelera')
  await sleep(500)
  await click('Deshacer')
  await see('ya no está en la Papelera')
  check((await load(b)).ticketNumber === b.ticketNumber, 'la nota se recupera desde el aviso')

  // 3. Varias de "+90 días"
  await goNotes()
  await tab(4)
  await waitFor(`document.querySelectorAll('tbody [role="checkbox"]').length > 0`, 'las casillas')
  await see('marca las casillas')
  await shot('m6-viejas')
  const old = (await api('GET', '/service-notes?age=old&limit=100')).data.notes
  const total = await js(`document.querySelectorAll('tbody tr').length`)
  await js(`document.querySelector('tbody tr td').click()`)
  await see('1 marcada')
  check((await js('location.hash')) === '#/notes', 'marcar no abre la nota')
  await js(`document.querySelector('thead [role="checkbox"]').click()`)
  await sleep(300)
  await see(`${total} marcadas`)
  await js(`document.querySelector('thead [role="checkbox"]').click()`)
  await sleep(300)
  check(!(await js(`document.body.innerText.includes('marcadas')`)), 'se quitan todas')
  await js(`document.querySelector('tbody tr td').click()`)
  await sleep(200)
  await see('Ya se entregó')
  const first = old[0]
  await shot('m7-marcadas')
  await click('Ya se entregó')
  await opened(first.ticketNumber)
  await shot('m8-confirmar')
  await click('Sí, ya se entregó', footer)
  await closed()
  await waitFor(`!${row(first)}`, 'se va de "+90 días"')
  let n = await load(first)
  check(n.status === 'delivered' && !n.items[0].warranty, 'queda entregada, sin garantía')
  check(new Date(n.items[0].deliveredAt) < Date.now() - 86_400_000, 'con la fecha de entonces')
  await click('Deshacer')
  await waitFor(`!!${row(first)}`, 'Deshacer la regresa')
  n = await load(first)
  check(n.status === first.status, 'como estaba')
  await js(`document.querySelector('thead [role="checkbox"]').click()`)
  await sleep(300)
  await click('Se quedaron en el taller')
  await opened('a Mis productos, en')
  await shot('m9-se-quedaron')
  await key('Escape')
  await closed()

  // 4. La etiqueta sale sola al guardar, si esta PC lo tiene prendido
  await js(`localStorage.setItem('chentel-auto-label', '2')`)
  await js(`location.hash = '#/settings'`)
  await see('Imprimir la etiqueta al guardar la nota')
  await js(`document.querySelector('#opt-sola').scrollIntoView({ block: 'center' })`)
  check(
    await js(`document.querySelector('#opt-sola').innerText.includes('Sí, 2 copias')`),
    'se elige en Configuración'
  )
  await shot('m10-ajuste')
  await js(`location.hash = '#/notes/new'`)
  await waitFor(`!!document.querySelector('#client-name')`, 'Nueva nota')
  await sleep(500)
  await type('#client-name', 'Cliente Etiqueta')
  await type('#client-phone', '0000007771')
  await sleep(600)
  await click('Laptop')
  await type('input[id$="-brand"]', 'HP')
  await type('input[id$="-defect"]', 'No prende')
  await sleep(300)
  await js(`document.querySelector('#note-received [role="radio"]')?.click()`)
  await sleep(300)
  await click('Guardar nota')
  await see('Nota guardada')
  await see('2 etiquetas enviadas a la impresora')
  await see('Imprimir otra vez')
  check(
    (await js(`document.activeElement.textContent.trim()`)) === 'Nueva nota',
    'el siguiente Enter no saca otra etiqueta'
  )
  await shot('m11-guardada')
}
