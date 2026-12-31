// Fase C: nota con 2 aparatos → etiquetas en PDF (2 páginas) → marcar A listo →
// entregar solo A (la nota sigue "En taller") → B listo → entregar B → "Entregados".
// Usa los datos de `npm run db:seed` (cliente Fernanda, técnico Roberto).
//   CHENTEL_E2E_PICK_SAVE=/ruta/etiquetas.pdf npm run e2e -- scripts/e2e/flujos/c-dos-aparatos.mjs
import fs from 'node:fs'

const check = (ok, msg) => {
  if (!ok) throw new Error('Falló: ' + msg)
  console.log('✓', msg)
}

export default async ({ js, sleep, shot, type, key, api, waitFor }) => {
  /** Clic al botón con ese texto dentro de `scope` (por defecto, toda la página) */
  const click = async (text, scope = 'body') => {
    const r = await js(`(() => {
      const root = document.querySelector(${JSON.stringify(scope)})
      if (!root) return 'SIN ' + ${JSON.stringify(scope)}
      const els = [...root.querySelectorAll('button, a')]
        .filter(e => e.textContent.trim().includes(${JSON.stringify(text)}) && !e.disabled)
      if (!els.length) return 'NO ENCONTRADO'
      els[0].click(); return 'clic'
    })()`)
    if (r !== 'clic') throw new Error(`No se pudo dar clic en "${text}" (${scope}): ${r}`)
    await sleep(350)
  }
  const dialog = '[role="dialog"]'
  const cardA = 'article[aria-label$="-A"]'
  const cardB = 'article[aria-label$="-B"]'

  await sleep(2000)
  await js(`location.hash = '#/notes/new'`)
  await sleep(1200)

  // 1. Cliente y aparato A
  await type('#client-name', 'fernanda')
  await waitFor(`!!document.querySelector('[role="option"]')`, 'el cliente en la lista')
  await key('ArrowDown')
  await key('Enter')
  await sleep(400)
  await type('input[aria-label="Tipo de aparato"]', 'cel')
  await key('Enter')
  await sleep(500)
  await type('[id$="-brand"]', 'Apple')
  await key('Enter')
  await type('[id$="-defect"]', 'Batería no dura')
  await key('Enter')
  await shot('c1-un-aparato')

  // 2. Agregar otro aparato (B)
  await click('Agregar otro aparato')
  await sleep(500)
  const b = 'section[aria-label="Aparato B"]'
  await type(`${b} input[aria-label="Tipo de aparato"]`, 'laptop')
  await key('Enter')
  await sleep(500)
  await type(`${b} [id$="-brand"]`, 'HP')
  await key('Enter')
  await type(`${b} [id$="-defect"]`, 'No enciende')
  await key('Enter')
  await click('Roberto')
  await shot('c2-dos-aparatos')
  await key('Enter', 2 /* Ctrl+Enter guarda */)
  await waitFor(`document.body.innerText.includes('Nota guardada')`, 'nota guardada')
  const folio = await js(`document.body.innerText.match(/ID-\\d+(?=-A)/)?.[0]`)
  check(Boolean(folio), `nota guardada con A y B (${folio})`)
  check(
    await js(`document.body.innerText.includes('Imprimir 2 etiquetas')`),
    'botón principal: imprimir 2 etiquetas'
  )
  await shot('c3-guardada')

  // 3. Etiquetas en PDF: una página por aparato
  const pdfPath = process.env.CHENTEL_E2E_PICK_SAVE
  if (pdfPath) {
    fs.rmSync(pdfPath, { force: true })
    await click('Guardar como PDF')
    await waitFor(`document.body.innerText.includes('PDF guardado')`, 'PDF guardado')
    const pdf = fs.readFileSync(pdfPath)
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
    check(pages === 2, `PDF con ${pages} etiquetas (una por aparato)`)
  }

  // 4. Detalle: A listo
  await click('Ver la nota')
  await waitFor(`!!document.querySelector('${cardA}')`, 'detalle con tarjetas A y B')
  await shot('c4-detalle')
  await click('Marcar como listo', cardA)
  await waitFor(`!!document.querySelector('${dialog}')`, 'diálogo de listo')
  await type('#ready-work', 'Cambio de batería')
  await type('#ready-cost', '900')
  check(
    !(await js(`!!document.querySelector('${dialog} [role="radio"][aria-checked="true"]')`)),
    'quién reparó no se copia de quien recibió'
  )
  await js(`document.querySelector('${dialog} [role="radio"]').click()`)
  await sleep(200)
  await shot('c5-dialogo-listo')
  await click('Marcar como listo', dialog)
  await waitFor(`!document.querySelector('${dialog}')`, 'se cerró el diálogo')
  const noteId = await js(`location.hash.split('/').pop()`)
  let note = (await api('GET', `/service-notes/${noteId}`)).data
  check(note.items[0].status === 'completed', 'A quedó listo')
  check(note.status === 'pending', 'la nota sigue En taller (B en reparación)')

  // 5. Entregar solo A
  await click('Entregar', cardA)
  await waitFor(`!!document.querySelector('${dialog}')`, 'diálogo de entregar')
  await shot('c6-dialogo-entregar')
  await click('Entregar', `${dialog} [data-slot="dialog-footer"]`)
  await waitFor(`!document.querySelector('${dialog}')`, 'se cerró el diálogo')
  await sleep(600)
  note = (await api('GET', `/service-notes/${noteId}`)).data
  check(note.items[0].status === 'delivered' && note.items[0].warranty, 'A entregado con garantía')
  check(note.status === 'pending', 'la nota sigue En taller')

  await js(`location.hash = '#/notes'`)
  await sleep(1200)
  await click('En taller', '[role="tablist"]')
  await sleep(800)
  check(
    await js(`document.body.innerText.includes(${JSON.stringify(folio)})`),
    'aparece en "En taller"'
  )
  await shot('c7-lista-en-taller')

  // 6. B listo y entregado
  await js(`location.hash = '#/notes/${noteId}'`)
  await waitFor(`!!document.querySelector('${cardB}')`, 'detalle')
  await click('Marcar como listo', cardB)
  await waitFor(`!!document.querySelector('${dialog}')`, 'diálogo de listo')
  check(
    await js(`!!document.querySelector('${dialog} [role="radio"][aria-checked="true"]')`),
    'la segunda vez ya viene el último que reparó'
  )
  await click('Marcar como listo', dialog)
  await waitFor(`!document.querySelector('${dialog}')`, 'se cerró el diálogo')
  await click('Entregar', cardB)
  await waitFor(`!!document.querySelector('${dialog}')`, 'diálogo de entregar')
  // B se marcó listo sin costo: al entregar avisa que falta el precio
  check(
    await js(`document.querySelector('${dialog}').innerText.includes('Falta el precio de')`),
    'avisa que falta el precio de B'
  )
  await click('Entregar', `${dialog} [data-slot="dialog-footer"]`)
  await waitFor(
    `document.querySelector('${dialog}')?.innerText.includes('¿Entregar sin precio?')`,
    'pregunta antes de entregar sin precio'
  )
  check(true, 'al dar Entregar sin precio, pregunta "¿Entregar sin precio?"')
  await shot('c8a-sin-precio')
  await click('Ponerle precio', dialog)
  await sleep(200)
  const priceB = `#deliver-price-${note.items[1].id}`
  check(
    await js(`document.activeElement === document.querySelector('${priceB}')`),
    '"Ponerle precio" lleva al campo del precio'
  )
  await type(priceB, '350')
  await click('Entregar', `${dialog} [data-slot="dialog-footer"]`)
  await waitFor(`!document.querySelector('${dialog}')`, 'se cerró el diálogo')
  await sleep(600)
  note = (await api('GET', `/service-notes/${noteId}`)).data
  check(note.status === 'delivered', 'con los dos entregados, la nota pasa a Entregados')
  check(Number(note.items[1].finalCost) === 350, 'B se entregó con su precio ($350)')
  await shot('c8-detalle-entregado')

  await js(`location.hash = '#/notes'`)
  await sleep(1200)
  await click('Entregados', '[role="tablist"]')
  await sleep(800)
  check(
    await js(`document.body.innerText.includes(${JSON.stringify(folio)})`),
    'aparece en "Entregados"'
  )
  await shot('c9-lista-entregados')

  // 7. "Entregar todo": otra nota con dos aparatos ya listos → un solo botón
  const client = (await api('GET', '/clients?q=fernanda')).data[0]
  const tech = (await api('GET', '/technicians')).data[0]
  const other = (
    await api('POST', '/service-notes', {
      clientId: client.id,
      items: [
        { deviceType: 'tele', brand: 'LG', defect: 'No enciende' },
        { deviceType: 'control', brand: 'Sony', defect: 'Drift' }
      ],
      sendWhatsApp: false
    })
  ).data
  for (const it of other.items) {
    await api('POST', `/service-notes/${other.id}/items/${it.id}/ready`, {
      repairedById: tech?.id ?? null,
      sendWhatsApp: false
    })
  }
  await js(`location.hash = '#/notes/${other.id}'`)
  await waitFor(`document.body.innerText.includes('Entregar todo (2)')`, 'botón Entregar todo')
  check(true, 'con dos listos aparece "Entregar todo (2)"')
  await click('Entregar todo')
  await waitFor(`!!document.querySelector('${dialog}')`, 'diálogo de entregar')
  check(
    await js(
      `[...document.querySelectorAll('${dialog} button[role="checkbox"]')].filter(b => b.getAttribute('aria-checked') === 'true').length >= 2`
    ),
    'los dos aparatos vienen marcados'
  )
  await shot('c10-entregar-todo')
  // Sin precio en los dos: se puede entregar así, después de confirmarlo
  await click('Entregar', `${dialog} [data-slot="dialog-footer"]`)
  await waitFor(
    `document.querySelector('${dialog}')?.innerText.includes('¿Entregar sin precio?')`,
    'pregunta antes de entregar sin precio'
  )
  await click('Entregar sin precio', dialog)
  await waitFor(`!document.querySelector('${dialog}')`, 'se cerró el diálogo')
  await sleep(800)
  const done = (await api('GET', `/service-notes/${other.id}`)).data
  check(done.status === 'delivered', 'con "Entregar todo" la nota pasa a Entregados')
  check(
    done.items.every((it) => it.finalCost === null),
    '"Entregar sin precio" los deja sin precio'
  )
  const msg = done.whatsappMessages.at(-1)?.message ?? ''
  check(
    msg.includes('Se entregaron tus 2 equipos.'),
    'el WhatsApp dice "Se entregaron tus 2 equipos."'
  )
}
