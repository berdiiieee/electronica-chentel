// "No tiene arreglo" pregunta cuánto se cobra de revisión (opcional) y al devolver ya viene puesto.
// Usa los datos de `npm run db:seed` (cliente Fernanda).
//   E2E_DB=<base sembrada> node scripts/e2e/driver.mjs scripts/e2e/flujos/c-sin-arreglo.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor }) => {
  const dialog = '[role="dialog"]'
  const footer = `${dialog} [data-slot="dialog-footer"]`
  const click = async (text, scope = 'body') => {
    const r = await js(`(() => {
      const root = document.querySelector(${JSON.stringify(scope)})
      const el = [...(root?.querySelectorAll('button, a') ?? [])]
        .find(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      el?.click(); return !!el
    })()`)
    if (!r) throw new Error(`No se pudo dar clic en "${text}" (${scope})`)
    await sleep(350)
  }
  const says = (text) =>
    js(`!!document.querySelector('${dialog}')?.innerText.includes(${JSON.stringify(text)})`)
  const closed = () => waitFor(`!document.querySelector('${dialog}')`, 'se cerró la ventana')
  const itemOf = async (id) => (await api('GET', `/service-notes/${id}`)).data.items[0]

  await sleep(2000)
  const client = (await api('GET', '/clients?q=fernanda')).data[0]
  const newNote = async (extra = {}) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        items: [{ deviceType: 'laptop', brand: 'HP', defect: 'Estaba en corto', ...extra }],
        sendWhatsApp: false
      })
    ).data
  const openNote = async (id) => {
    await js(`location.hash = '#/notes/${id}'`)
    await waitFor(
      `[...document.querySelectorAll('button')].some(b => b.textContent.includes('No tiene arreglo'))`,
      'el detalle de la nota'
    )
    await sleep(300)
  }

  // 1. Sin costo al recibirla: se anota la revisión al marcarla
  const a = await newNote()
  await openNote(a.id)
  await click('No tiene arreglo')
  await waitFor(`!!document.querySelector('#unrepairable-cost')`, 'el campo de la revisión')
  check(
    await js(`document.activeElement?.id === 'unrepairable-cost'`),
    'la ventana abre con el cursor en la revisión'
  )
  await shot('sa1-ventana')
  await click('Cancelar', dialog)
  await closed()
  check((await itemOf(a.id)).status === 'pending', 'Cancelar no cambia nada')

  await click('No tiene arreglo')
  await type('#unrepairable-cost', '200')
  await shot('sa2-con-precio')
  await key('Enter')
  await closed()
  let item = await itemOf(a.id)
  check(item.status === 'unrepairable', 'con Enter queda sin arreglo')
  check(Number(item.estimatedCost) === 200, 'la revisión queda en $200')
  await sleep(300)
  await shot('sa3-detalle')

  // 2. Al devolverla ya viene puesta
  await click('Devolver al cliente')
  await waitFor(`!!document.querySelector('${dialog}')`, 'la ventana de entregar')
  check(
    (await js(`document.querySelector('#deliver-price-${item.id}')?.value`)) === '200',
    'al devolver, la revisión ya viene en $200'
  )
  check(await says('$200.00'), 'dice cuánto cobrar')
  await shot('sa4-devolver')
  await click('Entregar', footer)
  await closed()
  await sleep(500)
  item = await itemOf(a.id)
  check(Number(item.finalCost) === 200 && !!item.deliveredAt, 'se devolvió y se cobraron $200')

  // 3. Vacío: no se cobra y no estorba
  const b = await newNote()
  await openNote(b.id)
  await click('No tiene arreglo')
  await click('Sí, no tiene arreglo', footer)
  await closed()
  item = await itemOf(b.id)
  check(
    item.status === 'unrepairable' && item.estimatedCost === null,
    'sin precio también se puede marcar'
  )

  // 4. Tenía revisión y un costo final de una reparación que no quedó
  const c = await newNote({ estimatedCost: 150 })
  const url = `/service-notes/${c.id}/items/${c.items[0].id}`
  await api('PUT', url, { finalCost: 900 })
  await openNote(c.id)
  await click('No tiene arreglo')
  check(
    (await js(`document.querySelector('#unrepairable-cost')?.value`)) === '150',
    'viene puesta la revisión que se anotó al recibirla'
  )
  check(await says('Tenía un costo final de $900.00'), 'avisa que se quita el costo final')
  await shot('sa5-costo-final')
  await click('Sí, no tiene arreglo', footer)
  await closed()
  item = await itemOf(c.id)
  check(
    Number(item.estimatedCost) === 150 && item.finalCost === null,
    'solo queda la revisión de $150'
  )
}
