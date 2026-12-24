// Nueva nota → mandarla a la Papelera → recuperarla. Usa los datos de `npm run db:seed`
// (cliente Fernanda, técnico Roberto).
//   node scripts/e2e/driver.mjs scripts/e2e/flujos/a1-papelera.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, clickText, waitFor }) => {
  await sleep(2000)
  // 1. Nueva nota con cliente existente
  await js(`location.hash = '#/notes/new'`)
  await sleep(1200)
  await type('#client-name', 'fernanda')
  await waitFor(`!!document.querySelector('[role="option"]')`, 'el cliente en la lista')
  await key('ArrowDown')
  await key('Enter')
  await sleep(400)
  await type('input[aria-label="Tipo de aparato"]', 'tele')
  await sleep(300)
  await key('Enter')
  await sleep(800)
  await clickText('LG')
  await clickText('No enciende')
  await clickText('Roberto')
  await key('Enter', 2 /* Ctrl+Enter guarda */)
  await sleep(1500)
  const folio = await js(`document.body.innerText.match(/ID-\\d+/)?.[0]`)
  check(Boolean(folio), `nota guardada (${folio})`)
  await shot('a1-guardada')

  // 2. Ver la nota y mandarla a la Papelera
  await clickText('Ver la nota')
  await sleep(1200)
  // "Más" (menú de Radix: se abre con teclado) → Mandar la nota a la Papelera
  await js(
    `[...document.querySelectorAll('section button')].find(b => b.textContent.includes('Más')).focus()`
  )
  await key('Enter')
  await sleep(400)
  await clickText('Mandar la nota a la Papelera', '[role="menuitem"]')
  await sleep(500)
  await shot('a1-confirmar-papelera')
  await clickText('Mandar a la Papelera')
  await sleep(1200)
  check(
    !(await js(
      `(document.querySelector('table[aria-label="Notas"]')?.innerText ?? '').includes(${JSON.stringify(folio)})`
    )),
    'la nota ya no está en la lista'
  )

  // 3. Configuración → Papelera → Recuperar
  await js(`location.hash = '#/settings'`)
  await sleep(800)
  await clickText('Papelera', 'nav button')
  await sleep(1000)
  await shot('a1-papelera')
  await clickText('Recuperar')
  await sleep(1200)
  check(
    await js(`document.body.innerText.includes('La Papelera está vacía')`),
    'la Papelera quedó vacía'
  )
  await js(`location.hash = '#/notes'`)
  await sleep(1200)
  await clickText('Todas', '[role="tab"]')
  await sleep(800)
  check(
    await js(
      `(document.querySelector('table[aria-label="Notas"]')?.innerText ?? '').includes(${JSON.stringify(folio)})`
    ),
    'la nota regresó a la lista'
  )
}
