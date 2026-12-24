// Una nota completa sin tocar el mouse, de recibir a entregar: F9 guarda, imprime, marca listo y
// entrega; Ctrl+P imprime, Enter busca y Esc regresa. Lo demás de los atajos está en c-atajos.mjs.
//   d=$(mktemp -d) && CHENTEL_E2E_PICK_PRINT=$d/impresa.pdf npm run e2e -- scripts/e2e/flujos/c-atajos-nota.mjs
import fs from 'node:fs'

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

const CTRL = 2
const DIALOG = '[role="dialog"][data-state="open"]'

export default async ({ js, sleep, shot, type, key, api, waitFor, cdp }) => {
  const PDF = process.env.CHENTEL_E2E_PICK_PRINT
  if (!PDF)
    throw new Error('Falta CHENTEL_E2E_PICK_PRINT (sin él se abriría el diálogo de imprimir)')

  const hash = () => js('location.hash')
  const dialog = () =>
    js(`[...document.querySelectorAll('${DIALOG}')].at(-1)?.querySelector('h2')?.innerText ?? ''`)
  const focused = () =>
    js(`(() => {
      const el = document.activeElement
      return el.getAttribute('aria-label') ?? el.innerText?.split('\\n')[0] ?? el.id
    })()`)
  /** Qué botones dicen "F9" en la pantalla o en la ventana de enfrente (debe ser uno) */
  const f9 = () =>
    js(`(() => {
      const front = [...document.querySelectorAll('${DIALOG}')].at(-1) ?? document.querySelector('main')
      return [...front.querySelectorAll('button, a')]
        .filter(b => getComputedStyle(b, '::after').content.includes('F9'))
        .map(b => b.innerText.trim())
        .join(' | ')
    })()`)
  /** Dos F9 seguidos cuentan como uno: entre uno y otro se espera lo que tarda en leerse */
  const main = async () => {
    await sleep(450)
    await key('F9')
  }
  const goTo = async (keyName, to, wait) => {
    await key(keyName)
    await waitFor(`location.hash === '${to}'`, `${keyName} va a ${to}`)
    if (wait) await waitFor(wait, to)
  }
  const printed = async () => {
    for (let i = 0; i < 60 && !fs.existsSync(PDF); i++) await sleep(100)
    const ok = fs.existsSync(PDF)
    fs.rmSync(PDF, { force: true })
    await sleep(300)
    return ok
  }

  await sleep(1200)
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 860,
    deviceScaleFactor: 1,
    mobile: false
  })
  await sleep(400)

  // 1. Una nota de principio a fin. F9 sin los datos: no guarda y señala qué falta
  const before = (await api('GET', '/service-notes/counts')).data.total
  await goTo('F2', '#/notes/new', `!!document.querySelector('#client-name')`)
  check((await f9()) === 'Guardar nota', 'en Nueva nota, F9 está en "Guardar nota"')
  await js(`(() => {
    window.__shakes = 0
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...a) {
      if (this.matches('[data-missing]')) window.__shakes += 1
      return animate.apply(this, a)
    }
  })()`)
  await main()
  check((await js('window.__shakes')) === 1, 'si falta algo, F9 sacude lo que falta')
  await key('p', CTRL)
  await waitFor(`document.body.innerText.includes('Primero guarda la nota')`, 'Ctrl+P sin guardar')
  check((await hash()) === '#/notes/new', 'Ctrl+P sin guardar dice qué hacer y no se sale')
  await type('#client-name', 'Prueba de teclado')
  await js(`document.querySelector('#client-phone').focus()`)
  await type('#client-phone', '0000007001')
  await sleep(500)
  await type('input[aria-label="Tipo de aparato"]', 'tele')
  await key('Enter')
  await sleep(600)
  await cdp('Input.insertText', { text: 'JVC' })
  await key('Enter')
  await cdp('Input.insertText', { text: 'No enciende' })
  await key('Escape')
  await key('Escape')
  check((await hash()) === '#/notes/new', 'dentro de un campo, Esc no se sale de la nota')
  await js(`[...document.querySelectorAll('[aria-label="Técnico que recibió"] button')][0].click()`)
  await sleep(200)
  await shot('atajos-2-nota')
  // Con el cursor todavía en un campo, y dos toques seguidos por accidente
  await js(`document.querySelector('[id$="-defect"]').focus()`)
  await sleep(450)
  await key('F9')
  await key('F9')
  await waitFor(`document.body.innerText.includes('Nota guardada')`, 'nota guardada con F9')
  check(
    (await api('GET', '/service-notes/counts')).data.total === before + 1,
    'F9 guarda desde un campo, y dos toques seguidos guardan una sola'
  )

  // 2. Ya guardada: F9 (o Ctrl+P) imprime su etiqueta
  check((await f9()) === 'Imprimir etiqueta', 'ya guardada, F9 está en "Imprimir etiqueta"')
  await shot('atajos-3-guardada')
  await main()
  check(await printed(), 'F9 la imprime')
  await sleep(450)
  await key('p', CTRL)
  check(await printed(), 'y Ctrl+P también')
  await key('F2')
  await waitFor(`!!document.querySelector('#client-name')`, 'F2 empieza otra')
  check(
    (await js(`document.querySelector('#client-name').value`)) === '',
    'F2 empieza otra nota, vacía'
  )

  // 3. Buscarla: Enter de corrido, sin esperar a que salga
  await goTo('F3', '#/notes', `!!document.querySelector('main tbody tr')`)
  check((await focused()) === 'Buscar notas', 'F3 deja el cursor en el buscador')
  await cdp('Input.insertText', { text: '0000007001' })
  await key('Enter')
  await waitFor(`/^#\\/notes\\/(?!new)/.test(location.hash)`, 'Enter abre la única que hay')
  await waitFor(`!!document.querySelector('article')`, 'el detalle')
  check(true, 'teclear y Enter de corrido abre la nota (antes había que esperar y repetirlo)')
  const noteId = (await hash()).split('/').pop()
  const item = async () => (await api('GET', `/service-notes/${noteId}`)).data.items[0]

  // 4. Imprimir, marcar listo y entregar
  await key('p', CTRL)
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'Ctrl+P en el detalle')
  check((await dialog()) === 'Imprimir etiqueta', 'Ctrl+P abre la etiqueta de la nota')
  check((await f9()) === 'Imprimir etiqueta', 'y F9 es imprimirla')
  await key('Escape')
  await waitFor(`!document.querySelector('${DIALOG}')`, 'cerró')
  check((await hash()).endsWith(noteId), 'Esc cierra la ventana y no se sale de la nota')
  check((await f9()) === 'Marcar como listo', 'en taller, F9 es "Marcar como listo"')
  await shot('atajos-4-detalle')
  await main()
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'Marcar como listo')
  await cdp('Input.insertText', { text: 'Se cambió la fuente' })
  await js(`document.querySelector('[role="dialog"] [role="radio"]').click()`)
  await js(`(() => {
    const box = document.querySelector('[role="dialog"] [role="checkbox"]')
    if (box?.getAttribute('aria-checked') === 'true') box.click()
  })()`)
  await sleep(200)
  await shot('atajos-5-listo')
  await main()
  await waitFor(`!document.querySelector('${DIALOG}')`, 'se guardó')
  check((await item()).status === 'completed', 'F9 lo marca como listo')
  check((await f9()) === 'Entregar', 'listo, F9 es "Entregar"')
  await main()
  await waitFor(`!!document.querySelector('${DIALOG}')`, 'Entregar')
  await js(`(() => {
    const boxes = [...document.querySelectorAll('[role="dialog"] [role="checkbox"]')]
    const whatsapp = boxes.at(-1)
    if (whatsapp?.getAttribute('aria-checked') === 'true') whatsapp.click()
  })()`)
  await main()
  await waitFor(`document.body.innerText.includes('¿Entregar sin precio?')`, 'pregunta')
  check((await f9()) === 'Ponerle precio', 'sin precio, F9 es "Ponerle precio" y no entregar')
  await main()
  await sleep(200)
  check(
    (await item()).status === 'completed' &&
      (await js(`document.activeElement.id`)).startsWith('deliver-price-'),
    'lleva al precio, sin entregar'
  )
  await cdp('Input.insertText', { text: '450' })
  await main()
  await waitFor(`!document.querySelector('${DIALOG}')`, 'se entregó')
  const delivered = await item()
  check(
    delivered.status === 'delivered' && Number(delivered.finalCost) === 450,
    'F9 lo entrega con su precio'
  )
  check((await f9()) === '', 'entregado, ya no hay botón de F9')

  // 5. Esc regresa a la lista
  await sleep(300)
  await js(`document.activeElement.blur()`)
  await key('Escape')
  await waitFor(`location.hash === '#/notes'`, 'Esc regresa')
  check(true, 'Esc regresa del detalle a la lista')
}
