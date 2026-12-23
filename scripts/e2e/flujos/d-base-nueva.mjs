// Fase D2: una versión vieja no abre una base de una versión más nueva.
// La base de E2E_DB debe tener una migración que este programa no trae, por ejemplo:
//   cp <base>.db /tmp/nueva.db && sqlite3 /tmp/nueva.db "INSERT INTO _prisma_migrations
//     (id, checksum, finished_at, migration_name, started_at, applied_steps_count)
//     VALUES ('x','x',1,'29991231000000_futuro',1,1)"
//   E2E_DB=/tmp/nueva.db npm run e2e -- scripts/e2e/flujos/d-base-nueva.mjs
const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, shot, waitFor }) => {
  await waitFor(
    `document.body.innerText.includes('Hay que actualizar el programa en esta PC')`,
    'pantalla de actualizar',
    40000
  )
  const text = await js('document.body.innerText')
  check(
    text.includes('es de una versión más nueva del programa') && text.includes('No se cambió nada'),
    'dice que la información es de una versión más nueva y que no se cambió nada'
  )
  check(
    text.includes('En desarrollo no se buscan versiones nuevas') &&
      !text.includes('Reintentar') &&
      !text.includes('El sistema no pudo iniciar'),
    'ofrece actualizar (en desarrollo: lo explica) en vez de "Reintentar"'
  )
  await shot('d2-base-nueva')
}
