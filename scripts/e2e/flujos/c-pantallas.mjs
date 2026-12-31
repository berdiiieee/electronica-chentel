// Las ventanas nuevas caben y se leen en 1366×768 y 1920×1080, con letra Compacto y Muy grande.
// (La ventana del programa mide menos que la pantalla: la barra de tareas y el título ocupan ~80.)
//   E2E_DB=<base sembrada> node scripts/e2e/driver.mjs scripts/e2e/flujos/c-pantallas.mjs
export default async ({ js, sleep, shot, key, api, waitFor, cdp }) => {
  const front = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].at(-1)`
  const click = async (text, scope = 'document.body') => {
    const ok = await js(`(() => {
      const el = [...(${scope}?.querySelectorAll('button, a, [role="menuitem"], [role="radio"]') ?? [])]
        .find(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      el?.click(); return !!el
    })()`)
    if (!ok) throw new Error(`No se pudo dar clic en "${text}"`)
    await sleep(350)
  }
  const more = async (index, option) => {
    await js(
      `[...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Más').slice(0, ${index} + 1).at(-1).focus()`
    )
    await key('Enter')
    await sleep(300)
    await click(option)
  }
  const close = async () => {
    await js(
      `${front}.querySelector('[data-slot="dialog-footer"] button:not([aria-haspopup])').click()`
    )
    await waitFor(`!document.querySelector('[role="dialog"]')`, 'se cerró la ventana')
  }
  const bad = []

  await sleep(1500)
  const client = (await api('GET', '/clients?q=fernanda')).data[0]
  const make = async (item) =>
    (
      await api('POST', '/service-notes', {
        clientId: client.id,
        items: [{ deviceType: 'laptop', brand: 'HP', defect: 'No prende', ...item }],
        sendWhatsApp: false
      })
    ).data
  const inShop = await make({ estimatedCost: 150 })
  const ready = await make({ estimatedCost: 150 })
  const tech = (await api('GET', '/technicians')).data[0]
  await api('POST', `/service-notes/${ready.id}/items/${ready.items[0].id}/ready`, {
    finalCost: 850,
    repairedById: tech.id,
    sendWhatsApp: true
  })
  const msg = (await api('GET', `/service-notes/${ready.id}`)).data.whatsappMessages[0]
  await api('POST', `/service-notes/${ready.id}/messages/${msg.id}/hold`)

  const paid = (
    await api('POST', '/service-notes', {
      clientId: client.id,
      items: [{ deviceType: 'laptop', brand: 'HP', defect: 'No prende', estimatedCost: 150 }],
      deposit: 300,
      sendWhatsApp: false
    })
  ).data
  const given = await make({ estimatedCost: 150 })
  await api('POST', `/service-notes/${given.id}/deliver`, { sendWhatsApp: false })
  const product = (
    await api('POST', '/products', {
      description: 'Laptop de prueba para vender',
      quantity: 3,
      purchasePrice: 100,
      status: 'for_sale'
    })
  ).data
  for (const unitPrice of [400, 500, 600])
    await api('POST', `/products/${product.id}/sell`, { quantity: 1, unitPrice })
  await js(`localStorage.setItem('chentel-products-tab', 'sold')`)

  const open = async (hash, text) => {
    await js(`location.hash = '${hash}'`)
    await waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, text)
    await sleep(400)
  }
  const screens = [
    ['lista', async () => open('#/notes', '1 aviso no salió')],
    ['avisos', async () => click('1 aviso no salió')],
    ['nota-lista', async () => open(`#/notes/${ready.id}`, 'Falta confirmar el aviso')],
    ['a-mano', async () => (await more(0, 'Mandar WhatsApp a mano'), sleep(500))],
    ['nota-taller', async () => open(`#/notes/${inShop.id}`, 'Marcar como listo')],
    ['listo', async () => click('Marcar como listo')],
    ['sin-arreglo', async () => click('No tiene arreglo')],
    ['anticipo', async () => open(`#/notes/${paid.id}`, 'Anticipo: $300.00')],
    ['no-quiso', async () => click('El cliente no quiso')],
    ['cancelar', async () => more(1, 'Cancelar (se hizo por error)')],
    ['entregada', async () => open(`#/notes/${given.id}`, 'quedan 30 días')],
    ['garantia', async () => more(1, 'Entrada por garantía')],
    ['por-error', async () => more(1, 'Se entregó por error')],
    ['vendidos', async () => open('#/products', product.description)],
    [
      'regresar-venta',
      async () => {
        await js(`[...document.querySelectorAll('tr')].find(r => r.innerText.includes('${product.description}'))
          .querySelector('[aria-haspopup="menu"]').focus()`)
        await key('Enter')
        await sleep(300)
        await click('Regresar a la venta')
      }
    ],
    ['nueva-nota', async () => open('#/notes/new', 'No tiene teléfono')]
  ]

  for (const [width, height, font] of [
    [1366, 690, 'compact'],
    [1366, 690, 'xlarge'],
    [1920, 1000, 'compact'],
    [1920, 1000, 'xlarge']
  ]) {
    await cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false
    })
    await js(`document.documentElement.dataset.fontSize = '${font}'`)
    for (const [name, go] of screens) {
      if (await js(`!!${front}`)) await close()
      await go()
      await shot(`p-${name}-${width}-${font}`)
      const problems = await js(`(() => {
        const out = []
        if (document.documentElement.scrollWidth > innerWidth) out.push('la página se sale de lado')
        const d = ${front}
        if (d) {
          const r = d.getBoundingClientRect()
          if (r.top < 0 || r.bottom > innerHeight) out.push('la ventana no cabe: ' + Math.round(r.top) + ' a ' + Math.round(r.bottom))
          if (d.scrollWidth > d.clientWidth) out.push('la ventana se sale de lado')
          const foot = d.querySelector('[data-slot="dialog-footer"]')?.getBoundingClientRect()
          if (foot && foot.bottom > innerHeight) out.push('los botones no se ven')
          for (const b of d.querySelectorAll('button'))
            if (b.offsetParent && b.scrollWidth > b.clientWidth + 1) out.push('texto cortado: ' + b.innerText)
        }
        return out
      })()`)
      for (const p of problems) bad.push(`${name} ${width} ${font}: ${p}`)
    }
    if (await js(`!!${front}`)) await close()
  }
  if (bad.length) throw new Error('Falló:\n  ' + bad.join('\n  '))
  console.log('✓ todas las ventanas caben')
}
