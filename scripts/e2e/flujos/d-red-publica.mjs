// Fase D3: aviso en la PC principal cuando Windows tiene la red como "Pública" (se finge).
//   CHENTEL_E2E_FAKE_NETWORK=Public npm run e2e -- scripts/e2e/flujos/d-red-publica.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, shot, waitFor, clickText, api }) => {
  if (process.env.CHENTEL_E2E_FAKE_NETWORK !== 'Public') {
    throw new Error('Corre esta prueba con CHENTEL_E2E_FAKE_NETWORK=Public')
  }
  await waitFor(`document.body.innerText.includes('Nueva nota')`, 'app lista', 20000)
  // PCs enlazadas es del encargado
  check((await api('POST', '/admin/unlock', { pin: '1234' })).ok, 'desbloquea con el PIN')
  await js(`location.hash = '#/settings'`)
  await waitFor(`document.body.innerText.includes('se cierra en')`, 'encargado')
  await clickText('PCs enlazadas', 'nav button')
  await waitFor(`document.body.innerText.includes('Enlazar otra PC')`, 'tarjeta de PCs enlazadas')
  await waitFor(`document.body.innerText.includes('como “Pública”')`, 'aviso de red pública', 10000)
  const text = await js('document.body.innerText')
  check(
    text.includes('Windows tiene la red “Red del local” como “Pública”'),
    'dice qué red está como Pública'
  )
  check(
    text.includes('Tipo de perfil de red') && text.includes('Red privada'),
    'explica cómo cambiarla a Privada (Windows 11)'
  )
  check(text.includes('Ya la cambié, revisar de nuevo'), 'tiene botón para revisar de nuevo')
  await js(
    `[...document.querySelectorAll('[role="alert"]')].find(e => e.innerText.includes('Pública'))?.scrollIntoView({ block: 'center' })`
  )
  await shot('d3-red-publica')
}
