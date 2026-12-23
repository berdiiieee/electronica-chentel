// Fase D2: aviso de versión nueva con una versión fingida (no baja nada de internet).
//   CHENTEL_E2E_FAKE_UPDATE=1.1.0 npm run e2e -- scripts/e2e/flujos/d-actualizacion.mjs
// 1. Aviso arriba: "Hay una versión nueva del programa (1.1.0)…"  2. Configuración →
// "Versión del programa" con la versión instalada  3. "Reiniciar y actualizar" pide
// confirmación y pasa a "Instalando…" (en la prueba no se cierra ni instala).
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, waitFor, clickText }) => {
  if (!process.env.CHENTEL_E2E_FAKE_UPDATE) {
    throw new Error('Corre esta prueba con CHENTEL_E2E_FAKE_UPDATE=1.1.0')
  }
  const version = process.env.CHENTEL_E2E_FAKE_UPDATE
  const text = () => js('document.body.innerText')
  const click = async (label, scope = 'body') => {
    const r = await js(`(() => {
      const root = document.querySelector(${JSON.stringify(scope)})
      const els = [...(root?.querySelectorAll('button') ?? [])]
        .filter(e => e.textContent.trim().includes(${JSON.stringify(label)}) && !e.disabled)
      if (!els.length) return 'NO ENCONTRADO'
      els[0].click(); return 'clic'
    })()`)
    if (r !== 'clic') throw new Error(`No se pudo dar clic en "${label}": ${r}`)
    await sleep(400)
  }

  // 1. Aviso arriba en cualquier pantalla
  await waitFor(
    `document.body.innerText.includes('Hay una versión nueva del programa (${version})')`,
    'aviso de versión nueva',
    20000
  )
  check(
    (await text()).includes('Se instala sola al cerrar el programa'),
    `aviso arriba: versión ${version}, se instala al cerrar`
  )
  await shot('d2-aviso')

  // 2. Configuración → Versión del programa
  await js(`location.hash = '#/settings'`)
  await waitFor(`document.body.innerText.includes('Versión del programa')`, 'sección de versión')
  await clickText('Versión del programa', 'nav button')
  await waitFor(
    `document.body.innerText.includes('Esta PC tiene la versión')`,
    'tarjeta de versión'
  )
  const info = await js('window.chentel.getUpdateInfo()')
  check(
    (await text()).includes(`Esta PC tiene la versión ${info.current}`),
    `la tarjeta muestra la versión instalada (${info.current})`
  )
  check(
    (await text()).includes(`La versión ${version} ya se bajó`),
    'la tarjeta dice que la versión nueva ya se bajó'
  )

  // 3. Reiniciar y actualizar: confirma antes
  await click('Reiniciar y actualizar', '[role="status"]')
  await waitFor(`!!document.querySelector('[role="alertdialog"], [role="dialog"]')`, 'confirmación')
  const dialog = await js(
    `document.querySelector('[role="alertdialog"], [role="dialog"]')?.innerText ?? ''`
  )
  check(
    dialog.includes(`¿Instalar la versión ${version} ahora?`) && dialog.includes('dale “Sí”'),
    'pide confirmación y avisa del permiso de Windows'
  )
  check(dialog.includes('la otra PC se queda esperando'), 'en la principal avisa de la otra PC')
  await shot('d2-confirmar')
  await click('Reiniciar y actualizar', '[role="alertdialog"], [role="dialog"]')
  await waitFor(
    `document.body.innerText.includes('Instalando la versión ${version}')`,
    'instalando',
    10000
  )
  check(true, 'pasa a "Instalando…" (en la prueba no se cierra)')
  await shot('d2-instalando')
}
