// Traer clientes y notas del programa anterior (archivo de Access .accdb).
// El archivo tiene datos reales de clientes: NUNCA se pone en el repo. Se usa una copia
// y una base de prueba (E2E_DB); las capturas quedan en la carpeta temporal.
//   CHENTEL_E2E_PICK_FILE=/ruta/copia/Servicio.accdb E2E_DB=/ruta/.dev-data/chentel.db \
//     node scripts/e2e/driver.mjs scripts/e2e/flujos/d-importar-anterior.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, shot, waitFor, clickText, api }) => {
  if (!/\.(accdb|mdb)$/i.test(process.env.CHENTEL_E2E_PICK_FILE ?? '')) {
    throw new Error('Corre esta prueba con CHENTEL_E2E_PICK_FILE=<copia del .accdb>')
  }
  await waitFor(`document.body.innerText.includes('Nueva nota')`, 'app lista', 20000)
  const before = await api('GET', '/service-notes?limit=1')
  check(before.ok, 'lee las notas antes de traer nada')

  // Es una opción del encargado: el PIN se pide con su ventana (probada en otros flujos)
  check((await api('POST', '/admin/unlock', { pin: '1234' })).ok, 'desbloquea con el PIN')
  await js(`location.hash = '#/settings'`)
  await waitFor(`document.body.innerText.includes('se cierra en')`, 'encargado')
  await clickText('Traer datos del programa anterior', 'nav button')
  await waitFor(
    `document.body.innerText.includes('Elegir el archivo del programa anterior')`,
    'tarjeta del programa anterior'
  )
  check(
    (await clickText('Elegir el archivo del programa anterior')) === 'clic',
    'botón para elegir el archivo'
  )
  await waitFor(`document.body.innerText.includes('Esto trae el archivo')`, 'resumen', 30000)
  const text = await js('document.body.innerText')
  check(/La siguiente nota será\s*ID-\d{4,}/.test(text), 'dice cuál será la siguiente nota')
  check(text.includes('pendientes') && text.includes('entregadas'), 'cuenta las notas por estado')
  check(text.includes('Notas nuevas que se agregan'), 'dice cuántas notas se agregan')
  await js(
    `[...document.querySelectorAll('section')].find(s => s.innerText.includes('Traer datos del programa anterior'))?.scrollIntoView({ block: 'start' })`
  )
  await shot('importar-resumen')

  // Por si el permiso se acabó mientras se leía el archivo
  check((await api('POST', '/admin/unlock', { pin: '1234' })).ok, 'el PIN sigue abierto')
  check((await clickText('Traer los datos')) === 'clic', 'botón Traer los datos')
  await waitFor(
    `document.body.innerText.includes('¿Traer los datos del programa anterior?')`,
    'pide confirmar'
  )
  await clickText('Sí, traerlos')
  await waitFor(
    `document.body.innerText.includes('Listo, ya se trajeron los datos')`,
    'termina de traerlos',
    60000
  )
  await shot('importar-listo')

  const notes = await api('GET', '/service-notes?limit=5')
  check(notes.ok && notes.data.notes.length > 0, 'las notas ya aparecen en la lista')

  // Repetir con el mismo archivo no duplica nada
  await clickText('Elegir el archivo del programa anterior')
  await waitFor(`document.body.innerText.includes('Esto trae el archivo')`, 'resumen otra vez')
  await waitFor(
    `document.body.innerText.includes('No hay nada nuevo: todo ya se había traído.')`,
    'la segunda vez no hay nada nuevo'
  )
  check(true, 'repetir no duplica nada')
  await shot('importar-repetir')
  await clickText('Listo')

  await js(`location.hash = '#/'`)
  await waitFor(`document.body.innerText.includes('Nueva nota')`, 'tablero')
  await shot('importar-tablero')
}
