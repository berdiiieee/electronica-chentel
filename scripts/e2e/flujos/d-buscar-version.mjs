// Fase D2: que la app SÍ busque versiones nuevas, con el electron-updater de verdad. En vez
// de preguntarle a GitHub, le pregunta a un servidor de mentira que abre esta misma prueba.
//   CHENTEL_E2E_UPDATE_FEED=http://127.0.0.1:48190 npm run e2e -- scripts/e2e/flujos/d-buscar-version.mjs
// (d-actualizacion finge que la versión ya se bajó y no pasa por aquí: por eso nadie vio que de
// la 1.0.1 a la 1.0.4 el actualizador no cargaba y el botón de buscar no hacía nada.)
// 1. "Buscar versión nueva" → "Buscando actualización…" en el encabezado → "al día" y aviso.
// 2. Con una más nueva → aviso "Hay una versión nueva"; si la bajada falla, lo dice.
// 3. Si no contestan (como sin internet) → lo dice, y se puede buscar otra vez.
import http from 'node:http'

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, waitFor, clickText }) => {
  const feed = process.env.CHENTEL_E2E_UPDATE_FEED
  if (!feed) {
    throw new Error('Corre esta prueba con CHENTEL_E2E_UPDATE_FEED=http://127.0.0.1:48190')
  }

  // latest.yml (Windows) o latest-mac.yml: qué versión es la más nueva
  let latest = ''
  const server = http.createServer((req, res) => {
    if (!/\/latest[^/]*\.yml/.test(req.url)) {
      res.writeHead(404).end()
      return
    }
    // Tantito lento, para alcanzar a ver "Buscando…"
    setTimeout(() => {
      const file = `chentel-${latest}.${req.url.includes('mac') ? 'zip' : 'exe'}`
      res.end(
        [
          `version: ${latest}`,
          'files:',
          `  - url: ${file}`,
          '    sha512: AAAA',
          '    size: 10',
          `path: ${file}`,
          'sha512: AAAA',
          "releaseDate: '2026-01-01T00:00:00.000Z'"
        ].join('\n')
      )
    }, 900)
  })
  const listen = () =>
    new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(Number(new URL(feed).port), '127.0.0.1', resolve)
    })
  const stop = () =>
    new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections()
    })
  await listen()

  /** Lo que dice el aviso de versión del encabezado (aunque esté reducido a su ícono) */
  const header = (text, msg) =>
    waitFor(
      `[...document.querySelectorAll('header button')].some(b => (b.getAttribute('aria-label') ?? '').includes(${JSON.stringify(text)}))`,
      msg
    )
  const says = (text, msg) =>
    waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, msg)
  const search = async () => {
    // Si nadie contesta, "Buscando…" dura un instante: se anota desde antes del clic
    await js(`(() => {
      window.searchSeen = false
      const header = document.querySelector('header')
      new MutationObserver((_, me) => {
        const labels = [...header.querySelectorAll('button')].map(b => b.getAttribute('aria-label') ?? '')
        if (!labels.some(l => l.includes('Buscando actualización…'))) return
        window.searchSeen = true
        me.disconnect()
      }).observe(header, { subtree: true, childList: true, attributes: true })
    })()`)
    check(
      (await clickText('Buscar versión nueva', 'main button')) === 'clic',
      'clic en "Buscar versión nueva"'
    )
    await waitFor('window.searchSeen', 'el encabezado dice que está buscando')
  }

  try {
    const { current } = await js('window.chentel.getUpdateInfo()')
    await js(`location.hash = '#/settings'`)
    await says('Versión del programa', 'sección de versión')
    await clickText('Versión del programa', 'nav button')
    await says('Todavía no se ha buscado', 'tarjeta de versión, antes de buscar')

    // 1. Ya es la más nueva
    latest = current
    await search()
    await shot('d2-buscando')
    await header(`Versión ${current} · al día`, 'el encabezado dice que está al día')
    await says('Ya tienes la versión más nueva', 'aviso y tarjeta: ya es la más nueva')
    check(true, `buscó de verdad y dice que la ${current} es la más nueva`)
    await sleep(400)
    await shot('d2-al-dia')

    // 2. Hay una más nueva (el archivo no existe: la bajada falla y se tiene que decir)
    latest = '99.0.0'
    await search()
    await says('Hay una versión nueva: 99.0.0', 'aviso de versión nueva')
    check(true, 'avisa que hay una versión nueva')
    await header('No se pudo actualizar', 'si la bajada falla, el encabezado lo dice')
    check(true, 'si la bajada falla, lo dice')

    // 3. Nadie contesta
    await stop()
    await search()
    await header('No se pudo actualizar', 'sin conexión, el encabezado lo dice')
    await says('No se pudo buscar la versión nueva', 'aviso con el motivo')
    check(true, 'si no contestan, lo dice (no se queda en "Buscando…")')
    await shot('d2-sin-conexion')

    // …y cuando vuelve, se puede buscar otra vez
    await listen()
    latest = current
    await search()
    await header(`Versión ${current} · al día`, 'al volver la conexión, busca bien')
    check(true, 'al volver la conexión, busca bien')
  } finally {
    await stop()
  }
}
