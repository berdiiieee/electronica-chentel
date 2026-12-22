// La app empacada arranca su servidor, crea la base en USER_DATA/data y solo escucha
// en 127.0.0.1 con llave. Correrla dos veces con el mismo USER_DATA prueba que los
// datos se conservan.
//   npm run build:unpack   (en Mac: CSC_IDENTITY_AUTO_DISCOVERY=false)
//   U=$(mktemp -d) PACKAGED_BIN="dist/mac-arm64/Electronica Chentel.app/Contents/MacOS/Electronica Chentel" \
//     USER_DATA=$U node scripts/e2e/driver.mjs scripts/e2e/flujos/empacada.mjs
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export default async ({ js, api, sleep, shot, userData }) => {
  let state
  for (let i = 0; i < 40; i++) {
    state = await js('window.chentel.getServerState()')
    if (state.status !== 'starting') break
    await sleep(500)
  }
  if (state.status !== 'ready') throw new Error('El servidor no arrancó: ' + JSON.stringify(state))
  console.log('✓ servidor listo en el puerto', state.port)
  if (!fs.existsSync(path.join(userData, 'data', 'chentel.db')))
    throw new Error('No creó chentel.db')
  console.log('✓ base creada en', path.join(userData, 'data'))

  const name = 'Prueba Empacada'
  const before = await api('GET', '/technicians')
  if (!before.data.some((t) => t.name === name)) {
    const r = await api('POST', '/technicians', { name })
    if (r.status !== 201) throw new Error('No se pudo crear el técnico: ' + JSON.stringify(r))
    console.log('✓ técnico creado (vuelve a correr el flujo para ver que se conserva)')
  } else {
    console.log('✓ el técnico de la corrida anterior sigue ahí')
  }

  const code = execSync(
    `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:${state.port}/api/service-notes`
  ).toString()
  if (code !== '401') throw new Error('Sin llave debía dar 401, dio ' + code)
  console.log('✓ sin llave → 401')
  await shot('empacada')
}
