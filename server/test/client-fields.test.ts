import { describe, expect, it } from 'vitest'
import { editPhone, groupDigits, phoneDigits } from '../../src/renderer/src/lib/phone'
import * as server from '../src/lib/text'
import {
  chooseClient,
  choosePhone,
  clientPayload,
  clientReady,
  EMPTY_CLIENT,
  matchesClient,
  missingClient,
  needsCheck,
  phoneChecked,
  phoneFor,
  phoneFromName,
  phoneOwner,
  setNoPhone,
  typeName,
  typePhone,
  type NoteClient
} from '../../src/renderer/src/lib/note-client'

/** Las reglas de los campos Nombre y Teléfono de Nueva nota (sin pantalla). */

describe('escribir un teléfono', () => {
  /** Escribe, borra o pega en `text`, donde "|" es el cursor después del cambio */
  const edit = (before: string, text: string, forward = false): string => {
    const caret = text.indexOf('|')
    const r = editPhone(before, text.replace('|', ''), caret, forward)
    const shown = groupDigits(r.digits)
    const at = groupDigits(r.digits.slice(0, r.caret)).length
    return `${shown.slice(0, at)}|${shown.slice(at)}`
  }

  it('se acomoda solo mientras se escribe', () => {
    expect(edit('867', '8671|')).toBe('867 1|')
    expect(edit('867123', '867 1234|')).toBe('867 123 4|')
    expect(edit('86', '86a|')).toBe('86|')
    expect(edit('867123456', '867 123 4567|')).toBe('867 123 4567|')
  })

  it('al corregir uno de en medio, el cursor se queda ahí', () => {
    // 867 123 4567 → borrar el 3 → escribir un 9
    expect(edit('8671234567', '867 12| 4567')).toBe('867 12|4 567')
    expect(edit('867124567', '867 129|4 567')).toBe('867 129| 4567')
  })

  it('borrar un espacio borra el dígito de junto', () => {
    expect(edit('8671234567', '867|123 4567')).toBe('86|1 234 567')
    expect(edit('8671234567', '867|123 4567', true)).toBe('867| 234 567')
  })

  it('con los 10 completos uno de más no entra ni empuja al último', () => {
    expect(edit('8671234567', '867 123 45678|')).toBe('867 123 4567|')
    expect(edit('8671234567', '8679| 123 4567')).toBe('867| 123 4567')
  })

  it('al pegarlo se quita la lada de país', () => {
    expect(edit('', '+52 867 123 4567|')).toBe('867 123 4567|')
    expect(edit('', '044 (867) 123-4567|')).toBe('867 123 4567|')
    expect(editPhone('', '+1 956 123 4567', 15)).toMatchObject({
      digits: '9561234567',
      country: 'us'
    })
    expect(editPhone('', '8671234567', 10).country).toBeUndefined()
  })

  it('el servidor y la pantalla leen igual un teléfono', () => {
    for (const text of [
      '8671234567',
      '+52 867 123 4567',
      '+521 867 123 4567',
      '01 867 123 4567',
      '045-867-123-4567',
      '19561234567',
      '4567',
      '5212345678',
      ''
    ])
      expect(phoneDigits(text), text).toBe(server.phoneDigits(text))
  })
})

describe('el cliente de la nota', () => {
  const maria = {
    id: 'maria',
    name: 'María Ruiz',
    phone: '8670000001',
    phoneCountry: 'mx' as const,
    phones: [{ id: 'p1', phone: '9560000002', phoneCountry: 'us' as const }],
    serviceNotes: [
      { id: 'n1', ticketNumber: 'ID-1', date: '', contactPhone: '9560000002', items: [] }
    ]
  }
  const juan = {
    id: 'juan',
    name: 'Juan Vega',
    phone: '8670000003',
    phoneCountry: 'mx' as const,
    phones: []
  }
  const nameless = { ...juan, id: 'x', name: 'Sin nombre', phone: '8670000004' }

  /** Escribe un teléfono completo y contesta de quién es */
  const phone = (
    s: NoteClient,
    digits: string,
    owner: Parameters<typeof phoneChecked>[2] = null
  ): NoteClient => phoneChecked(typePhone(s, digits), digits, owner)
  const name = (text: string, s: NoteClient = EMPTY_CLIENT): NoteClient => typeName(s, text)

  it('elegirlo de la lista pone el último número que se usó', () => {
    const s = chooseClient(name('maria'), maria)
    expect(s).toMatchObject({ name: 'María Ruiz', phone: '9560000002', isUS: true })
    expect(clientReady(s)).toBe(true)
    expect(clientPayload(s)).toEqual({
      clientId: 'maria',
      clientName: 'María Ruiz',
      contactPhone: '9560000002',
      contactCountry: 'us',
      contactShared: false
    })
  })

  it('si se buscó por número, se pone ese (es el que se ve en la lista)', () => {
    expect(phoneFor(maria, 'maria 0001')?.phone).toBe('8670000001')
    expect(chooseClient(name('867 000-0001'), maria, '867 000-0001').phone).toBe('8670000001')
    expect(chooseClient(typePhone(EMPTY_CLIENT, '86700'), maria, '86700').phone).toBe('8670000001')
  })

  it('otro número escrito a mano se le agrega; al elegir uno suyo vuelve a ese', () => {
    const chosen = chooseClient(EMPTY_CLIENT, maria)
    const typed = typePhone(chosen, '8670000009')
    expect(needsCheck(typed)).toBe(true)
    const s = phoneChecked(typed, '8670000009', null)
    expect(needsCheck(s)).toBe(false)
    expect(clientPayload(s)).toMatchObject({
      clientId: 'maria',
      contactPhone: '8670000009',
      contactShared: false
    })
    expect(choosePhone(s, { phone: '8670000001', isUS: false })).toMatchObject({
      client: maria,
      phone: '8670000001'
    })
    // Escribir uno de los suyos trae su país
    expect(typePhone(chosen, '8670000001').isUS).toBe(false)
    expect(needsCheck(typePhone(chosen, '8670000001'))).toBe(false)
  })

  it('cliente nuevo: se registra al guardar', () => {
    const s = phone(name('  Rosa Gil '), '8670000010')
    expect(missingClient(s)).toBeNull()
    expect(clientPayload(s)).toEqual({
      newClient: { name: 'Rosa Gil', phone: '8670000010', phoneCountry: 'mx' }
    })
  })

  it('dice qué falta', () => {
    expect(missingClient(EMPTY_CLIENT)).toBe('nombre y teléfono del cliente')
    expect(missingClient(name('Rosa'))).toBe('teléfono del cliente')
    expect(missingClient(phone(EMPTY_CLIENT, '8670000010'))).toBe('nombre del cliente')
    expect(missingClient(typePhone(name('Rosa'), '867'))).toBe('el teléfono completo')
  })

  it('con el teléfono completo y sin nombre (o con parte del suyo), se elige solo', () => {
    expect(phone(EMPTY_CLIENT, juan.phone, juan)).toMatchObject({ client: juan, name: 'Juan Vega' })
    expect(phone(name('juan'), juan.phone, juan).name).toBe('Juan Vega')
    // Una respuesta de un número que ya se cambió no elige a nadie
    const changed = typePhone(EMPTY_CLIENT, '867000000')
    expect(phoneChecked(changed, juan.phone, juan).client).toBeNull()
  })

  it('si se corrige el número del que salió solo, ya no es él', () => {
    // Se tecleó mal un dígito y salió Juan
    const wrong = phone(name('jua'), juan.phone, juan)
    expect(wrong.client).toBeNull()
    const found = phone(name('juan'), juan.phone, juan)
    expect(found).toMatchObject({ client: juan, name: 'Juan Vega' })
    expect(typePhone(found, '867000000')).toMatchObject({ client: null, name: 'juan' })
    // Al que eligió la persona sí se le cambia el número
    expect(typePhone(chooseClient(EMPTY_CLIENT, juan), '867').client).toBe(juan)
    // El nombre que ya se le escribió a una ficha sin nombre no se pierde
    const nameTyped = typeName(phone(EMPTY_CLIENT, nameless.phone, nameless), 'Sofía')
    expect(typePhone(nameTyped, '867')).toMatchObject({ client: null, name: 'Sofía' })
  })

  it('el teléfono escrito en el nombre se pasa a su campo', () => {
    expect(phoneFromName(name('867 123 4567'))).toMatchObject({ name: '', phone: '8671234567' })
    expect(phoneFromName(name('+1 956 123 4567'))).toMatchObject({
      phone: '9561234567',
      isUS: true
    })
    expect(phoneFromName(name('4567')).phone).toBe('4567')
    for (const s of [
      name('Rosa 4567'),
      typePhone(name('4567'), '867'),
      chooseClient(name('4'), maria)
    ])
      expect(phoneFromName(s)).toBe(s)
  })

  it('mientras llega la búsqueda, la lista se queda con los que siguen coincidiendo', () => {
    for (const q of ['ruiz mar', '0001', 'maria 0002', '867 000-0001'])
      expect(matchesClient(maria, q), q).toBe(true)
    expect(matchesClient(maria, 'maria vega')).toBe(false)
    expect(matchesClient({ ...maria, otherNames: 'Pedro Gil' }, 'gil')).toBe(true)
  })

  it('con otro nombre no: es quien dio el teléfono de un familiar', () => {
    const s = phone(name('Pedro'), juan.phone, juan)
    expect(s.client).toBeNull()
    expect(phoneOwner(s)).toBe(juan)
    expect(clientReady(s)).toBe(true)
    expect(clientPayload(s)).toEqual({
      clientId: 'juan',
      clientName: 'Pedro',
      contactPhone: juan.phone,
      contactCountry: 'mx'
    })
    // "Es la misma persona"
    expect(chooseClient(s, juan)).toMatchObject({ name: 'Juan Vega', phone: juan.phone })
    // O escribe el nombre completo de él
    expect(typeName(s, 'juan vega').client).toBe(juan)
    // "Jua" todavía no es "Juan"
    expect(phone(name('Jua'), juan.phone, juan).client).toBeNull()
  })

  it('un cliente registrado con el teléfono de otro: solo para esa nota', () => {
    const s = phone(chooseClient(EMPTY_CLIENT, maria), juan.phone, juan)
    expect(s.client).toBe(maria)
    expect(phoneOwner(s)).toBe(juan)
    expect(clientPayload(s)).toMatchObject({ clientId: 'maria', contactShared: true })
    // Al revés se tecleó mal el número: al elegirla a ella se pone el suyo, no el de Juan
    const wrong = typeName(phone(EMPTY_CLIENT, juan.phone, juan), 'maria')
    expect(chooseClient(wrong, maria).phone).toBe('9560000002')
  })

  it('cambiar el nombre del elegido es cambiar de cliente: su teléfono no se queda', () => {
    const chosen = chooseClient(name('maria'), maria)
    const s = typeName(chosen, 'María Ruizo')
    expect(s).toMatchObject({ client: null, phone: '', name: 'María Ruizo' })
    // Si fue sin querer, al regresarlo todo vuelve
    expect(typeName(typeName(s, 'María Ruizos'), 'María Ruiz')).toEqual(chosen)
    // Corregirle un acento no es cambiar de cliente
    expect(typeName(chosen, 'Maria Ruiz').client).toBe(maria)
  })

  it('el teléfono escrito a mano sí se queda', () => {
    // Dio el teléfono de Juan, salió Juan, y en realidad es su hijo
    const s = typeName(phone(EMPTY_CLIENT, juan.phone, juan), 'Pedro')
    expect(s).toMatchObject({ client: null, phone: juan.phone, name: 'Pedro' })
    expect(phoneOwner(s)).toBe(juan)
    expect(needsCheck(s)).toBe(false)
    // Al vaciar el nombre para escribir otro, no vuelve a salir Juan
    expect(typeName(s, '').client).toBeNull()

    // Dio un número nuevo y luego se encontró que ya era cliente: se le agrega
    const known = chooseClient(phone(name('maria'), '8670000009'), maria)
    expect(known).toMatchObject({ client: maria, phone: '8670000009' })
    expect(clientPayload(known)).toMatchObject({ clientId: 'maria', contactPhone: '8670000009' })
  })

  it('las fichas sin nombre del programa anterior se completan', () => {
    const s = phone(EMPTY_CLIENT, nameless.phone, nameless)
    expect(s).toMatchObject({ client: nameless, name: '' })
    expect(missingClient(s)).toBe('nombre del cliente')
    const named = typeName(s, 'Sofía')
    expect(named.client).toBe(nameless)
    expect(clientPayload(named)).toMatchObject({ clientId: 'x', clientName: 'Sofía' })
    // Con el nombre ya escrito, no pregunta si es "Sin nombre"
    expect(phone(name('Sofía'), nameless.phone, nameless)).toMatchObject({
      client: nameless,
      name: 'Sofía'
    })
    expect(chooseClient(name('sin nom'), nameless).name).toBe('')
  })
})

describe('sin teléfono', () => {
  const lupe = { ...EMPTY_CLIENT, name: 'Doña Lupe' }

  it('con la casilla basta el nombre', () => {
    expect(missingClient(lupe)).toBe('teléfono del cliente')
    const s = setNoPhone(lupe, true)
    expect(missingClient(s)).toBeNull()
    expect(clientReady(s)).toBe(true)
    expect(clientPayload(s)).toEqual({ newClient: { name: 'Doña Lupe' } })
    expect(missingClient(setNoPhone(EMPTY_CLIENT, true))).toBe('nombre del cliente')
  })

  it('al escribir un número se quita la casilla', () => {
    const s = typePhone(setNoPhone(lupe, true), '0000001234')
    expect(s.noPhone).toBe(false)
    expect(clientPayload(s)).toMatchObject({ newClient: { phone: '0000001234' } })
  })

  it('quien ya está registrado sin teléfono no obliga a ponerlo', () => {
    const s = chooseClient(EMPTY_CLIENT, { id: 'c1', name: 'Doña Lupe', phone: null })
    expect(clientReady(s)).toBe(true)
    expect(clientPayload(s)).toEqual({ clientId: 'c1', clientName: 'Doña Lupe' })
    // Y si trae uno, se le agrega
    expect(clientPayload(typePhone(s, '0000001234'))).toMatchObject({
      clientId: 'c1',
      contactPhone: '0000001234'
    })
  })
})
