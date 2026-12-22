// Base dañada → pantalla "El sistema no pudo iniciar" y la app cierra bien.
//   D=$(mktemp -d) && echo basura > $D/chentel.db
//   DATA_DIR=$D node scripts/e2e/driver.mjs scripts/e2e/flujos/arranque-fallido.mjs
export default async ({ js, sleep, shot }) => {
  let state
  for (let i = 0; i < 30; i++) {
    state = await js('window.chentel.getServerState()')
    if (state.status === 'failed') break
    await sleep(500)
  }
  if (state.status !== 'failed') throw new Error('Se esperaba fallo, quedó: ' + state.status)
  console.log('✓ estado failed:', state.error)
  if (!(await js(`document.body.innerText.includes('El sistema no pudo iniciar')`))) {
    throw new Error('No se ve la pantalla de error')
  }
  console.log('✓ pantalla de error visible')
  await shot('arranque-fallido')
}
