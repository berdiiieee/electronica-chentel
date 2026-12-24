// Estadísticas abre en "Esta semana" y se queda en el último periodo que se eligió (pedido del
// usuario, 23 dic 2026). Un mes elegido en la gráfica es solo para verlo.
//   npm run e2e -- scripts/e2e/flujos/c-estadisticas.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

const PERIODS = '[aria-label="Periodo de las cuentas"]'

export default async ({ js, sleep, shot, key, waitFor }) => {
  const chosen = () =>
    js(`document.querySelector('${PERIODS} [aria-checked="true"]')?.innerText.trim() ?? 'ninguno'`)
  /** Abre Estadísticas y, si lo pide, pone el PIN */
  const open = async () => {
    await key('F8')
    await waitFor(
      `!!document.querySelector('${PERIODS}') || !!document.querySelector('[role="dialog"]')`,
      'Estadísticas'
    )
    if (await js(`!!document.querySelector('[role="dialog"]')`))
      for (const digit of '1234') await key(digit)
    await waitFor(`!!document.querySelector('${PERIODS}')`, 'las cuentas')
  }
  /** Como cerrar el programa y volverlo a abrir */
  const reopen = async () => {
    await js(`location.hash = '#/notes'`)
    await sleep(200)
    await js('location.reload()')
    await sleep(800)
    await waitFor(`!!document.querySelector('main input[aria-label="Buscar notas"]')`, 'abrió')
    await open()
  }
  const choose = (name) =>
    js(
      `[...document.querySelectorAll('${PERIODS} button')].find(b => b.innerText.includes('${name}')).click()`
    )

  await sleep(1200)
  await open()
  check((await chosen()) === 'Esta semana', 'la primera vez abre en "Esta semana"')
  await shot('estadisticas-1')

  await choose('Este mes')
  await waitFor(`document.body.innerText.includes('Pendientes de este mes')`, 'este mes')
  await js(`location.hash = '#/notes'`)
  await sleep(300)
  await open()
  check((await chosen()) === 'Este mes', 'al ir y regresar se queda en lo que se eligió')
  await reopen()
  check((await chosen()) === 'Este mes', 'y también al volver a abrir el programa')

  // La gráfica: un mes se ve un momento, no se queda guardado
  await waitFor(
    `!!document.querySelector('main svg [role="button"], main svg [tabindex="0"]')`,
    'la gráfica'
  )
  await js(
    `[...document.querySelectorAll('main svg [role="button"], main svg [tabindex="0"]')][0].dispatchEvent(new MouseEvent('click', { bubbles: true }))`
  )
  await waitFor(
    `!document.querySelector('${PERIODS} [aria-checked="true"]')`,
    'un mes de la gráfica'
  )
  await reopen()
  check((await chosen()) === 'Este mes', 'un mes elegido en la gráfica no se queda guardado')

  await js(`localStorage.setItem('chentel-stats-period', 'algo que ya no existe')`)
  await reopen()
  check((await chosen()) === 'Esta semana', 'si lo guardado ya no existe, "Esta semana"')
}
