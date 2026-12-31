// En Estadísticas, la liga "+90 días" abre esa pestaña en Notas (abría "Todas").
// Necesita una nota sin entregar de hace más de 90 días:
//   cp <base>.db /tmp/vieja.db && sqlite3 /tmp/vieja.db "UPDATE service_notes SET date = date - 8640000000
//     WHERE id = (SELECT id FROM service_notes WHERE status = 'pending' LIMIT 1)"
//   E2E_DB=/tmp/vieja.db node scripts/e2e/driver.mjs scripts/e2e/flujos/c-liga-90-dias.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, key, waitFor }) => {
  const tab = () => js(`document.querySelector('[role="tab"][aria-selected="true"]')?.innerText`)
  const link = `[...document.querySelectorAll('main a')].find(a => a.innerText.includes('+90'))`
  await sleep(1200)
  check((await tab()).includes('Todas'), 'Notas abre en "Todas"')
  await key('F8')
  await waitFor(`!!document.querySelector('[role="dialog"]')`, 'pide el PIN')
  for (const digit of '1234') await key(digit)
  const all = `[...document.querySelectorAll('[aria-label="Periodo de las cuentas"] button')].find(b => b.innerText.trim() === 'Todo')`
  await waitFor(`!!${all}`, 'las cuentas')
  await js(`${all}.click()`)
  await waitFor(`!!${link}`, 'la liga (¿la base tiene una nota vieja?)')
  await js(`${link}.click()`)
  await waitFor(`location.hash === '#/notes' && !!document.querySelector('main tbody tr')`, 'Notas')
  check((await tab()).includes('+90'), 'la liga abre la pestaña "+90 días"')
  await shot('liga-90')
  await js(`document.querySelector('main tbody tr').click()`)
  await waitFor(`!!document.querySelector('article')`, 'la nota')
  await js(`document.querySelector('[data-back-key]').click()`)
  await waitFor(`location.hash === '#/notes'`, 'regresó')
  check((await tab()).includes('+90'), 'y al regresar de una nota sigue en ella')
}
