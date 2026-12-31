// Avisos de WhatsApp: precio correcto, qué pasa si no salen, mandarlos a mano, la rueda del ratón en
// los campos de dinero y ventanas que no pierden lo escrito. Nunca se manda nada: WhatsApp no está
// conectado y la liga de WhatsApp Web se guarda en un archivo.
//   E2E_DB=<base sembrada> node scripts/e2e/driver.mjs scripts/e2e/flujos/c-avisos.mjs
import fs from 'node:fs'

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const dialog = '[role="dialog"]'
  const front = `[...document.querySelectorAll('${dialog}[data-state="open"]')].at(-1)`
  const click = async (text, scope = 'document.body') => {
    const r = await js(`(() => {
      const el = [...(${scope}?.querySelectorAll('button, a, [role="menuitem"], [role="radio"]') ?? [])]
        .find(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      el?.click(); return !!el
    })()`)
    if (!r) throw new Error(`No se pudo dar clic en "${text}"`)
    await sleep(400)
  }
  /** Los menús de Radix se abren con el teclado */
  const openMore = async (index) => {
    await js(
      `[...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Más').slice(0, ${index} + 1).at(-1).focus()`
    )
    await key('Enter')
    await sleep(300)
  }
  const says = (text) => js(`!!${front}?.innerText.includes(${JSON.stringify(text)})`)
  const page = (text) => js(`document.body.innerText.includes(${JSON.stringify(text)})`)
  const closed = () => waitFor(`!document.querySelector('${dialog}')`, 'se cerró la ventana')
  const load = async (id) => (await api('GET', `/service-notes/${id}`)).data
  const at = (selector) =>
    js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  const mouse = (kind, p, extra = {}) =>
    cdp('Input.dispatchMouseEvent', { type: kind, ...p, button: 'left', clickCount: 1, ...extra })

  await sleep(2000)
  const client = (await api('GET', '/clients?q=fernanda')).data[0]
  const newNote = async (items = [{}]) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        items: items.map((i) => ({ deviceType: 'laptop', brand: 'HP', defect: 'No prende', ...i })),
        sendWhatsApp: false
      })
    ).data
  const openNote = async (id) => {
    await js(`location.hash = '#/notes/${id}'`)
    await waitFor(
      `[...document.querySelectorAll('button')].some(b => b.textContent.includes('Marcar como listo'))`,
      'el detalle de la nota'
    )
    await sleep(300)
  }

  // 1. Marcar como listo: la revisión no es el costo, y se ve a qué número va
  const a = await newNote([{ estimatedCost: 150 }])
  await openNote(a.id)
  await click('Marcar como listo')
  await waitFor(`!!document.querySelector('#ready-cost')`, 'la ventana de listo')
  check(await says('000 000 1001'), 'dice a qué número se avisa')
  check(await says('Revisión: $150.00'), 'la revisión sale aparte')
  check(await says('el mensaje no dirá cuánto es'), 'avisa que falta el costo final')
  await shot('av1-listo-sin-costo')

  // 2. La rueda del ratón ya no cambia el precio, y solo entran números
  await type('#ready-cost', '$1,500 pesos')
  const cost = () => js(`document.querySelector('#ready-cost').value`)
  check((await cost()) === '1500', '"$1,500 pesos" queda en 1500')
  const point = await at('#ready-cost')
  await mouse('mouseMoved', point, { button: 'none' })
  for (const deltaY of [120, 120, -240, -120])
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point, deltaX: 0, deltaY })
  await key('ArrowUp')
  await sleep(200)
  check((await cost()) === '1500', 'la rueda y las flechas no lo cambian')
  check(!(await says('el mensaje no dirá cuánto es')), 'con costo ya no avisa')

  // 3. Lo escrito no se pierde
  await mouse('mousePressed', { x: 8, y: 400 })
  await mouse('mouseReleased', { x: 8, y: 400 })
  await sleep(300)
  check((await cost()) === '1500', 'el clic afuera no cierra la ventana')
  await key('Escape')
  await sleep(300)
  check(await says('¿Cerrar y perder lo escrito?'), 'Esc pregunta')
  await shot('av2-perder-lo-escrito')
  await key('Enter')
  await sleep(300)
  check((await cost()) === '1500', 'Enter sigue escribiendo')
  await js(`document.querySelector('[data-slot="dialog-close"]').click()`)
  await sleep(300)
  check(await says('¿Cerrar y perder lo escrito?'), 'la × también pregunta')
  await click('Cerrar', front)
  await closed()
  check((await load(a.id)).items[0].status === 'pending', 'al cerrar no se guardó nada')

  // Sin escribir nada, Esc cierra a la primera
  await click('Marcar como listo')
  await waitFor(`!!document.querySelector('#ready-cost')`, 'la ventana de listo')
  await key('Escape')
  await closed()
  check(true, 'sin escribir, Esc cierra a la primera')

  // 4. El aviso no ha salido: no dice "Se le avisó"
  await click('Marcar como listo')
  await waitFor(`!!document.querySelector('#ready-cost')`, 'la ventana de listo')
  await type('#ready-cost', '850')
  if (await js(`!${front}.querySelector('[role="radio"][aria-checked="true"]')`))
    await js(`${front}.querySelector('[role="radio"]')?.click()`)
  await sleep(200)
  await click('Marcar como listo', front)
  await closed()
  await waitFor(
    `document.body.innerText.includes('esperando a que se conecte WhatsApp')`,
    'el aviso esperando'
  )
  check(!(await page('Se le avisó')), 'mientras no sale, no dice "Se le avisó"')
  const [m] = (await load(a.id)).whatsappMessages
  check(m.message.includes('COSTO: $850.00'), 'el mensaje dice el costo final')
  await shot('av3-en-camino')

  // 5. A mano: abre WhatsApp Web con el número y el texto
  const link = () => new URL(fs.readFileSync(process.env.CHENTEL_E2E_PICK_OPEN, 'utf8'))
  await click('Mandar a mano')
  await waitFor(`!!${front}`, 'la pregunta')
  check(await says('¿Ya lo mandaste?'), 'pregunta si ya se mandó')
  const url = link()
  check(url.host === 'web.whatsapp.com', 'abre WhatsApp Web')
  check(url.searchParams.get('phone') === '520000001001', 'con el número completo')
  check(url.searchParams.get('text') === m.message, 'con el mensaje completo')
  await shot('av4-ya-lo-mandaste')
  await click('Todavía no', front)
  await closed()
  await waitFor(`document.body.innerText.includes('Falta confirmar el aviso')`, 'el aviso en rojo')
  await shot('av5-no-se-pudo')

  // 6. Notas lo dice y deja resolverlo
  await js(`location.hash = '#/notes'`)
  await waitFor(`document.body.innerText.includes('1 aviso no salió')`, 'el aviso en Notas')
  await shot('av6-notas')
  await click('1 aviso no salió')
  await waitFor(`!!${front}?.innerText.includes('${a.ticketNumber}')`, 'la lista de avisos')
  await shot('av7-lista')
  await click('Ya le avisé', front)
  await waitFor(`${front}.innerText.includes('Todos los avisos salieron')`, 'la lista vacía')
  await click('Cerrar', front)
  await closed()
  await waitFor(`!document.body.innerText.includes('1 aviso no salió')`, 'Notas sin el aviso')
  check(true, '"Ya le avisé" lo quita de Notas')

  // 7. Escribir uno a mano desde "Más"
  await js(`location.hash = '#/notes/${a.id}'`)
  await waitFor(`document.body.innerText.includes('Mensajes de WhatsApp')`, 'la nota')
  await sleep(400)
  await openMore(0)
  await shot('av8-mas')
  await click('Mandar WhatsApp a mano')
  await waitFor(`!!document.querySelector('#manual-text')`, 'la ventana de escribir')
  await shot('av9-a-mano')
  await click('En blanco', front)
  check(
    (await js(`document.querySelector('#manual-text').value`)) === '',
    '"En blanco" empieza vacío'
  )
  await type('#manual-text', 'Hola, ¿a qué hora pasa? Ñandú & más')
  await click('Abrir WhatsApp Web', front)
  check(
    link().searchParams.get('text') === 'Hola, ¿a qué hora pasa? Ñandú & más',
    'acentos y signos llegan bien'
  )
  await click('Todavía no', front)
  check(
    (await js(`document.querySelector('#manual-text').value`)).startsWith('Hola'),
    '"Todavía no" regresa a lo escrito'
  )
  await click('Abrir WhatsApp Web', front)
  await click('Sí, ya lo mandé', front)
  await closed()
  check((await load(a.id)).whatsappMessages[0].manual, 'queda como enviado a mano')
  await shot('av10-historial')

  // 8. Sin arreglo: el aviso viene marcado y dice la revisión
  const b = await newNote([{ estimatedCost: 150 }])
  await openNote(b.id)
  await click('No tiene arreglo')
  await waitFor(`!!document.querySelector('#unrepairable-cost')`, 'la ventana de sin arreglo')
  check(
    await js(`${front}.querySelector('[role="checkbox"]').ariaChecked === 'true'`),
    'el aviso viene marcado'
  )
  await shot('av11-sin-arreglo')
  await click('Sí, no tiene arreglo', front)
  await closed()
  const [u] = (await load(b.id)).whatsappMessages
  check(
    u.message.includes('no tuvo arreglo') && u.message.includes('REVISIÓN: $150.00'),
    'el mensaje dice que no tuvo arreglo y la revisión'
  )
}
