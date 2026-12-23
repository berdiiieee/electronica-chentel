// Instalación nueva → asistente "Esta es la PC principal" → primera nota con el folio elegido.
// Necesita una carpeta de datos VACÍA:
//   d=$(mktemp -d) && MODE=setup DATA_DIR=$d node scripts/e2e/driver.mjs scripts/e2e/flujos/a2-asistente-principal.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, clickText, waitFor, api }) => {
  await waitFor(`document.body.innerText.includes('¿Qué hace esta computadora?')`, 'asistente')
  await clickText('Esta es la PC principal')
  await waitFor(`!!document.querySelector('#setup-business')`, 'paso nombre del taller')
  await js(`document.querySelector('#setup-business').select()`)
  await type('#setup-business', 'Taller de Prueba')
  await key('Enter')
  await waitFor(`!!document.querySelector('#setup-device')`, 'paso nombre de la PC')
  check(
    (await js(`document.querySelector('#setup-device').value`)) === 'Taller',
    'sugiere "Taller" como nombre'
  )
  await key('Enter')
  await waitFor(`document.body.innerText.includes('PIN del encargado')`, 'paso PIN')
  for (const d of '2468') await key(d)
  await waitFor(`document.body.innerText.includes('Escribe el PIN otra vez')`, 'confirmar PIN')
  for (const d of '2460') await key(d)
  await waitFor(`document.body.innerText.includes('no son iguales')`, 'avisa si no coinciden')
  check(true, 'avisa cuando los dos PIN no coinciden')
  await shot('a2-pin-distinto')
  for (const d of '2468') await key(d)
  await sleep(200)
  for (const d of '2468') await key(d)
  await waitFor(`!!document.querySelector('#setup-folio')`, 'paso folio')
  await js(`document.querySelector('#setup-folio').select()`)
  await type('#setup-folio', '500')
  await waitFor(`document.body.innerText.includes('ID-0500')`, 'vista previa del folio')
  check(true, 'muestra "La primera nota será ID-0500"')
  await key('Enter')
  await waitFor(`!!document.querySelector('#setup-backup-pass')`, 'paso contraseña de respaldos')
  await type('#setup-backup-pass', 'corta')
  await waitFor(`document.body.innerText.includes('Le faltan 3 caracteres')`, 'aviso de mínimo 8')
  check(true, 'avisa cuántos caracteres le faltan a la contraseña')
  await type('#setup-backup-pass', '-segura')
  await type('#setup-backup-pass2', 'corta-segurx')
  await waitFor(`document.body.innerText.includes('no son iguales')`, 'avisa si no coinciden')
  await js(
    `(() => { const i = document.querySelector('#setup-backup-pass2'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`
  )
  await type('#setup-backup-pass2', 'corta-segura')
  await shot('a2-respaldo')
  await clickText('Siguiente')
  await waitFor(
    `document.querySelector('[aria-label="Código de recuperación"]')?.textContent.length > 20`,
    'código'
  )
  const code = await js(
    `document.querySelector('[aria-label="Código de recuperación"]').innerText.replace(/\\s+/g, '-')`
  )
  check(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/.test(code), `muestra el código de recuperación (${code})`)
  await shot('a2-codigo')
  await type('#setup-last5', 'AAAAA')
  await waitFor(`document.body.innerText.includes('No coincide')`, 'rechaza los 5 equivocados')
  await js(
    `(() => { const i = document.querySelector('#setup-last5'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`
  )
  await type('#setup-last5', code.slice(-5).toLowerCase())
  await clickText('Terminar')
  await waitFor(`document.body.innerText.includes('Nueva nota')`, 'la app abre al terminar', 30000)
  check(true, 'terminó el asistente y abrió la app')

  const settings = await api('GET', '/settings')
  check(settings.data.businessName === 'Taller de Prueba', 'guardó el nombre del taller')
  check((await api('POST', '/admin/unlock', { pin: '2468' })).ok, 'el PIN elegido funciona')
  await waitFor(
    `window.chentel.request('GET', '/backup/status').then(r => r.data.lastOk?.verified === true)`,
    'primer respaldo',
    20000
  )
  check(true, 'la configuración hizo el primer respaldo y lo revisó')
  const client = await api('POST', '/clients', { name: 'Cliente Prueba', phone: '0000009001' })
  const note = await api('POST', '/service-notes', {
    clientId: client.data.id,
    items: [{ deviceType: 'tele', brand: 'LG', defect: 'No enciende' }],
    sendWhatsApp: false
  })
  check(
    note.data.ticketNumber === 'ID-0500',
    `la primera nota tiene el folio elegido (${note.data.ticketNumber})`
  )
  // El historial es del encargado: el PIN ya se abrió arriba
  await js(`location.hash = '#/settings'`)
  await waitFor(`document.body.innerText.includes('se cierra en')`, 'encargado')
  await clickText('Historial', 'nav button')
  await sleep(1500)
  await shot('a2-historial')
}
