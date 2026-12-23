// La app empacada (con fuses) arranca en el asistente, se configura como PC
// principal, crea la base en USER_DATA/data, abre el canal de red con su
// certificado y rechaza peticiones sin llave. Correrla dos veces con el mismo
// USER_DATA prueba que los datos y la configuración se conservan.
//   CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:unpack
//   U=$(mktemp -d) PACKAGED_BIN="dist/mac-arm64/Electronica Chentel.app/Contents/MacOS/Electronica Chentel" \
//     USER_DATA=$U node scripts/e2e/driver.mjs scripts/e2e/flujos/empacada.mjs
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const LAN_PORT = process.env.LAN_PORT ?? '47890'

export default async ({ js, api, sleep, shot, userData, waitFor, pid }) => {
  const info = await js('window.chentel.getAppInfo()')
  if (!info.mode) {
    console.log('✓ primera vez: aparece el asistente')
    await waitFor(`document.body.innerText.includes('¿Qué hace esta computadora?')`, 'asistente')
    const r = await js(`window.chentel.setupPrincipal('Taller')`)
    if (!r.ok) throw new Error('No se configuró como principal: ' + r.error)
    const init = await api('POST', '/setup/init', {
      businessName: 'Prueba Empacada',
      pin: '1234',
      firstFolio: 1,
      recoveryCode: await js('window.chentel.newRecoveryCode()')
    })
    if (init.status !== 201) throw new Error('setup/init falló: ' + JSON.stringify(init))
    console.log('✓ configurada como PC principal')
  } else {
    console.log(
      '✓ la configuración de la corrida anterior se conservó:',
      info.mode,
      info.deviceName
    )
  }

  let state
  for (let i = 0; i < 40; i++) {
    state = await js('window.chentel.getConnection()')
    if (state.status !== 'starting') break
    await sleep(500)
  }
  if (state.status !== 'ready') throw new Error('El servidor no arrancó: ' + JSON.stringify(state))
  console.log('✓ servidor listo')
  if (!fs.existsSync(path.join(userData, 'data', 'chentel.db')))
    throw new Error('No creó chentel.db')
  if (!fs.existsSync(path.join(userData, 'data', 'tls', 'key.bin')))
    throw new Error('No creó el certificado')
  console.log('✓ base y certificado (llave cifrada) en', path.join(userData, 'data'))

  const name = 'Prueba Empacada'
  const before = await api('GET', '/technicians')
  if (!before.data.some((t) => t.name === name)) {
    // Dar de alta técnicos es del encargado
    await api('POST', '/admin/unlock', { pin: '1234' })
    const r = await api('POST', '/technicians', { name })
    if (r.status !== 201) throw new Error('No se pudo crear el técnico: ' + JSON.stringify(r))
    console.log('✓ técnico creado (vuelve a correr el flujo para ver que se conserva)')
  } else {
    console.log('✓ el técnico de la corrida anterior sigue ahí')
  }

  await waitFor(`window.chentel.getAppInfo().then(i => i.lan?.ready)`, 'canal de red listo')
  const code = execSync(
    `curl -sk -o /dev/null -w "%{http_code}" https://127.0.0.1:${LAN_PORT}/api/service-notes`
  ).toString()
  if (code !== '401') throw new Error('Sin llave debía dar 401, dio ' + code)
  console.log(`✓ canal de red (HTTPS ${LAN_PORT}) sin llave → 401`)
  const listen = execSync(
    `lsof -nP -iTCP -sTCP:LISTEN | grep -E "^Electron|^Electroni" || true`
  ).toString()
  console.log('Puertos abiertos:\n' + listen)
  await shot('empacada')
  void pid
}
