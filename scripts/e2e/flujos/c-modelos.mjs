// Sugerencias de modelo al hacer la etiqueta de una laptop o PC (decisión del usuario, 23 dic
// 2026): pocas y generales (la línea, sin códigos), sin obligar, y en Mis productos también.
//   npm run e2e -- scripts/e2e/flujos/c-modelos.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

const MODEL = '#l-model'
const DELL = 'Dell Latitude,Dell Inspiron,Dell Vostro,Dell XPS,Dell Precision,Dell OptiPlex'

export default async ({ js, sleep, shot, key, type, api, waitFor, cdp }) => {
  const size = (width, height) =>
    cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false
    })
  const value = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).value`)
  /** Escribe en un campo borrando lo que tenía */
  const retype = async (sel, text) => {
    await js(`(() => {
      const i = document.querySelector(${JSON.stringify(sel)})
      i.focus()
      i.select()
    })()`)
    await cdp('Input.insertText', { text })
    await sleep(150)
  }
  const options = () =>
    js(`[...document.querySelectorAll('[role="option"]')].map(o => o.innerText.trim())`)
  /** La lista abierta: si cabe en la ventana, cuántos renglones se ven y qué dice */
  const popup = () =>
    js(`(() => {
      const list = document.querySelector('[role="listbox"]')
      if (!list) return null
      const box = list.parentElement.getBoundingClientRect()
      const rows = list.querySelector('[role="presentation"]').getBoundingClientRect()
      const seen = [...list.querySelectorAll('[role="option"]')].filter(o => {
        const r = o.getBoundingClientRect()
        return r.top >= rows.top - 1 && r.bottom <= rows.bottom + 1
      })
      return {
        fits: box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth,
        seen: seen.length,
        text: list.parentElement.innerText
      }
    })()`)

  await sleep(1200)
  await size(1366, 700)
  await api('POST', '/labels', { kind: 'laptop', model: 'HP Pavilion', ram: '8 GB' })
  await key('F7')
  await waitFor(`!!document.querySelector('[aria-label="Tipo de etiqueta"]')`, 'Etiquetas')
  await js(
    `[...document.querySelectorAll('[aria-label="Tipo de etiqueta"] button, [aria-label="Tipo de etiqueta"] label')].find(b => b.textContent.includes('Laptop')).click()`
  )
  await waitFor(`!!document.querySelector('${MODEL}')`, 'la de laptop')

  // 1. Conforme se escribe: las líneas de esa marca, todas a la vista
  check((await options()).length === 0, 'al llegar no se abre sola')
  await retype(MODEL, 'dell')
  await shot('modelos-1-dell')
  check((await options()).join() === DELL, '"dell" sugiere solo sus líneas generales')
  let list = await popup()
  check(list.fits && list.seen === 6, 'se ven todas sin mover la lista')
  for (const brand of ['hp', 'lenovo', 'asus', 'acer', 'mac']) {
    await retype(MODEL, brand)
    list = await popup()
    const found = await options()
    check(
      found.length > 1 && list.seen === found.length && !/opciones/.test(list.text),
      `"${brand}": ${found.length}, todas a la vista`
    )
  }

  // 2. Se elige con las flechas o con un clic, y se le puede agregar lo que falte
  await retype(MODEL, 'pav')
  await key('ArrowDown')
  await key('Enter')
  check((await value(MODEL)) === 'HP Pavilion' && !(await popup()), '↓ y Enter eligen')
  await cdp('Input.insertText', { text: ' 15' })
  await sleep(150)
  check(
    (await value(MODEL)) === 'HP Pavilion 15' && !(await popup()),
    'y se le puede agregar algo más sin que la lista estorbe'
  )
  await retype(MODEL, 'latitude')
  await js(`document.querySelector('[role="option"]').click()`)
  check((await value(MODEL)) === 'Dell Latitude', 'un clic elige')

  // 3. No obliga
  await retype(MODEL, 'dell')
  await key('Enter')
  check((await value(MODEL)) === 'dell' && !(await popup()), 'Enter sin elegir deja lo escrito')
  await retype(MODEL, 'Marca Rara Z9')
  check((await options()).length === 0, 'uno que no está se puede escribir igual')
  await waitFor(
    `!!document.querySelector('[aria-label="Imprimir"] img[alt="Vista previa de la etiqueta"]')`,
    'vista previa'
  )

  // 4. "Cambiar algo" ya lo trae escrito: la lista no tapa los demás datos
  await js(
    `[...document.querySelectorAll('[aria-labelledby="recent-labels"] button')].find(b => b.textContent.includes('Cambiar algo')).click()`
  )
  await sleep(400)
  check((await value(MODEL)) === 'HP Pavilion', '"Cambiar algo" trae el modelo')
  await js(`document.querySelector('${MODEL}').blur(); document.querySelector('${MODEL}').focus()`)
  await sleep(150)
  check(!(await popup()), 'y al llegar al campo la lista no se abre')

  // 5. Con la letra más grande y la ventana más chica
  const font = await js(`document.documentElement.dataset.fontSize ?? null`)
  await js(`document.documentElement.dataset.fontSize = 'xlarge'`)
  await size(1100, 700)
  await sleep(400)
  await retype(MODEL, 'hp')
  await sleep(200)
  list = await popup()
  await shot('modelos-2-letra-grande')
  check(list.fits && list.seen >= 3, 'con letra grande y ventana chica, la lista cabe y se usa')
  await key('Escape')
  await js(
    font
      ? `document.documentElement.dataset.fontSize = ${JSON.stringify(font)}`
      : `delete document.documentElement.dataset.fontSize`
  )
  await size(1366, 700)
  await sleep(300)

  // 6. En Mis productos: "Modelo corto"
  const product = await api('POST', '/products', {
    description: 'PC para modelos',
    purchasePrice: 100,
    status: 'for_sale'
  })
  check(product.status === 201, 'producto de prueba')
  await js(`localStorage.setItem('chentel-products-tab', 'for_sale'); location.hash = '#/products'`)
  const ROW = `[...document.querySelectorAll('tbody tr')].find(tr => tr.innerText.includes('PC para modelos'))`
  await waitFor(`!!(${ROW})`, 'el producto')
  await js(
    `[...(${ROW}).querySelectorAll('button')].find(b => b.textContent.includes('Editar')).click()`
  )
  await waitFor(`!!document.querySelector('[role="dialog"]')`, 'Editar')
  await js(
    `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes('Datos para la etiqueta')).click()`
  )
  await sleep(200)
  await type('#sp-name', 'dell')
  await sleep(200)
  await shot('modelos-3-producto')
  check((await options()).join() === DELL, 'también sugiere en “Modelo corto” de un producto')
  check((await popup()).fits, 'y la lista se ve dentro de la ventana')
  await retype('#sp-name', 'opti')
  await key('ArrowDown')
  await key('Enter')
  check((await value('#sp-name')) === 'Dell OptiPlex', 'se elige igual')
  await js(
    `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes('Guardar cambios')).click()`
  )
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'cerró Editar')
  const saved = (await api('GET', `/products/${product.data.id}`)).data
  check(saved.shortName === 'Dell OptiPlex', 'y se guarda en el producto')
}
