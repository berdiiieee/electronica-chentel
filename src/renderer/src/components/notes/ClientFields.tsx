import { useId, useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { InfoBar } from '@/components/common/InfoBar'
import { SuggestInput } from '@/components/common/SuggestInput'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { formatPhone } from '@/lib/format'
import {
  canHaveNoPhone,
  chooseClient,
  choosePhone,
  clientPhones,
  EMPTY_CLIENT,
  hasName,
  isTheirPhone,
  lastPhone,
  phoneComplete,
  phoneFromName,
  phoneOwner,
  phoneSettled,
  sameName,
  setNoPhone,
  typeName,
  typePhone,
  type ClientRecord,
  type NoteClient,
  type Phone
} from '@/lib/note-client'
import { lastDeviceText } from '@/lib/notes'
import { looksLikePhone, PHONE_LENGTH } from '@/lib/phone'
import { usePhoneInput } from '@/lib/use-phone-input'
import { cn } from '@/lib/utils'
import { AlreadyInShop } from './AlreadyInShop'
import { ClientOption } from './ClientOption'
import type { ClientMatches, NoteClientForm } from './use-note-client'

const FIELD = 'h-12 text-lg'
const LIST_NOTE = 'px-4 py-2.5 text-base text-muted-foreground'
/** Las sugerencias ocupan el ancho de los dos campos: 3 y 2 partes, con 1.25rem en medio */
const NAME_LIST = 'w-[calc(500%/3+1.25rem)]'
const PHONE_LIST = 'right-0 left-auto w-[calc(250%+1.25rem)]'
const OWN_LIST = 'right-0 left-auto w-max min-w-full'
/** Con más de estos ya no se ven todos de un vistazo: se dice cuántos son y cómo encontrarlo */
const MANY = 4
/** Si a esos números les atinan más de estos ("867" es la lada), todavía no se sugiere a nadie */
const TOO_MANY = 30

/**
 * De quién es la nota: Nombre y Teléfono, siempre a la vista. Los dos sugieren a los clientes que
 * ya han venido; al elegir uno se llenan solos, y el teléfono se puede cambiar a mano. Si no está,
 * se escriben sus datos y se registra al guardar la nota.
 *
 * Nunca se elige a un cliente porque se llame igual: Enter en el nombre pasa al teléfono, y para
 * elegirlo de la lista hay que marcarlo con las flechas o darle clic.
 */
export function ClientFields({
  form,
  nameRef,
  phoneRef,
  correcting,
  onDone
}: Readonly<{
  form: NoteClientForm
  nameRef: RefObject<HTMLInputElement | null>
  phoneRef: RefObject<HTMLInputElement | null>
  /** Es una nota ya hecha: no se avisa de los equipos que tiene aquí (este es uno) */
  correcting?: boolean
  /** El cliente quedó listo: pasar al siguiente paso */
  onDone: () => void
}>): ReactElement {
  const { state, set, byName } = form
  const hintId = useId()
  const [writing, setWriting] = useState(false)
  const { client } = state
  const owner = phoneOwner(state)
  const record = client ?? owner
  const query = state.name.trim()

  /** Pasa el cursor a lo que falta */
  function goOn(s: NoteClient): void {
    const halfPhone = s.phone !== '' && !phoneComplete(s)
    if (s.name.trim() === '' && !halfPhone) nameRef.current?.focus()
    else if (phoneSettled(s)) onDone()
    else {
      phoneRef.current?.focus()
      // Su número venía incompleto: lo que se escriba lo sustituye
      if (s.client) phoneRef.current?.select()
    }
  }

  function apply(s: NoteClient): void {
    set(s)
    goOn(s)
  }

  // Mientras se escribe el nombre, los que se llaman igual ya se ven en la lista
  const twins = record || writing ? [] : byName.clients.filter((c) => sameName(c.name, state.name))

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[3fr_2fr] gap-5">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="client-name">Nombre *</Label>
          <SuggestInput
            id="client-name"
            inputRef={nameRef}
            autoFocus
            aria-label="Nombre del cliente"
            aria-describedby={hintId}
            className={FIELD}
            maxLength={120}
            placeholder="Ej. Juan López"
            value={state.name}
            onChange={(name) => {
              setWriting(true)
              set((s) => typeName(s, name))
            }}
            options={byName.clients}
            optionKey={(c) => c.id}
            renderOption={(c) => <ClientOption client={c} query={query} />}
            onChoose={(c) => apply(chooseClient(state, c, query))}
            // Con un número no hay duda de que se está buscando: basta con Enter
            autoHighlight={looksLikePhone(query) && !byName.searching}
            countNote={countNote(byName, 'Escribe también el apellido o parte del teléfono.')}
            footer={
              byName.clients.length > 0 && (
                <p className={LIST_NOTE}>
                  {phoneComplete(state)
                    ? '¿No está? Se registra al guardar la nota.'
                    : '¿No está? Presiona Enter y escribe su teléfono: se registra al guardar.'}
                </p>
              )
            }
            onEnter={() => apply(phoneFromName(state))}
            onBlur={() => {
              setWriting(false)
              set(phoneFromName)
            }}
            listClassName={NAME_LIST}
          />
          <Hint id={hintId} error={!!byName.error}>
            {nameHint(state, byName)}
          </Hint>
        </div>

        <PhoneField
          form={form}
          inputRef={phoneRef}
          allowNone
          onChooseClient={(c) => apply(chooseClient(state, c, state.phone))}
          onChoosePhone={goOn}
          onEnter={() => goOn(state)}
        />
      </div>

      {/* Primero lo que hay que decidir: con letra grande, lo demás puede quedar más abajo */}
      {owner && (
        <OtherOwner
          state={state}
          owner={owner}
          onSame={() => apply(chooseClient(state, owner, state.phone))}
        />
      )}
      {client && (
        <InfoBar
          tone="success"
          title={hasName(client) ? 'Cliente registrado.' : 'Cliente registrado sin nombre.'}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                set(EMPTY_CLIENT)
                nameRef.current?.focus()
              }}
            >
              Cambiar cliente
            </Button>
          }
        >
          {client.serviceNotes && lastDeviceText(client)}
        </InfoBar>
      )}
      {twins.length === 1 && (
        <InfoBar
          title="Ya hay un cliente que se llama así:"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => apply(chooseClient(state, twins[0]))}
            >
              Es la misma persona
            </Button>
          }
        >
          {formatPhone(twins[0].phone)} · {lastDeviceText(twins[0])}
        </InfoBar>
      )}
      {twins.length > 1 && (
        <InfoBar
          title={`Ya hay ${twins.length} clientes que se llaman así.`}
          action={
            <Button variant="outline" size="sm" onClick={() => nameRef.current?.focus()}>
              Ver cuáles
            </Button>
          }
        />
      )}
      {record && !correcting && (
        <AlreadyInShop key={record.id} clientId={record.id} name={owner ? owner.name : undefined} />
      )}
    </div>
  )
}

function nameHint(state: NoteClient, byName: ClientMatches): string {
  const { name, phone, client } = state
  if (client) return hasName(client) ? '' : 'Escribe su nombre: se guarda en su ficha.'
  if (byName.error) return `No se pudo buscar: ${byName.error}`
  const text = name.trim()
  if (text === '')
    return phone === ''
      ? 'Si ya ha venido, sale en la lista al escribir.'
      : 'Escribe quién lo trae.'
  if (looksLikePhone(text) || text.length < 2 || phoneOwner(state)) return ''
  if (/\d{4}/.test(text)) return 'El teléfono va en el otro campo; aquí solo el nombre.'
  if (byName.searching && byName.clients.length === 0) return 'Buscando si ya ha venido…'
  return 'Cliente nuevo: se registra al guardar la nota.'
}

/** "28 clientes con “angel”…": con muchos parecidos, qué más escribir para encontrarlo */
function countNote({ total, query }: ClientMatches, howTo: string): ReactNode {
  if (total <= MANY) return null
  return (
    <>
      <strong className="font-semibold text-foreground">
        {total.toLocaleString('es-MX')} clientes
      </strong>{' '}
      con “{query}”. {looksLikePhone(query) ? 'Escribe más números, o su nombre.' : howTo}
    </>
  )
}

/* ------------------------------------------------------------------ */

/** Lo que sugiere el teléfono: un cliente que tiene esos números, u otro número del elegido */
type PhoneOption = { client: ClientRecord } | { own: Phone; note: string }

/** Teléfono al que se avisa, siempre editable. */
export function PhoneField({
  form: { state, set, byPhone },
  inputRef,
  autoFocus,
  allowNone,
  onChooseClient,
  onChoosePhone,
  onEnter
}: Readonly<{
  form: NoteClientForm
  inputRef?: RefObject<HTMLInputElement | null>
  autoFocus?: boolean
  /** Ofrece "No tiene teléfono" */
  allowNone?: boolean
  onChooseClient?: (client: ClientRecord) => void
  /** Se eligió otro de los números del cliente */
  onChoosePhone?: (s: NoteClient) => void
  /** Enter con el teléfono completo */
  onEnter?: () => void
}>): ReactElement {
  const hintId = useId()
  const { client, phone, isUS } = state
  const field = usePhoneInput(phone, (digits, country) => set((s) => typePhone(s, digits, country)))
  const own = client ? ownPhones(client, isTheirPhone(state) ? '' : phone) : []
  const found = !client && byPhone.total <= TOO_MANY ? byPhone.clients : []

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor="client-phone">Teléfono (10 dígitos){state.noPhone ? '' : ' *'}</Label>
      <SuggestInput<PhoneOption>
        id="client-phone"
        inputRef={inputRef}
        autoFocus={autoFocus}
        inputMode="numeric"
        aria-label="Teléfono del cliente"
        aria-describedby={hintId}
        className={cn(FIELD, 'font-mono')}
        placeholder={state.noPhone ? 'Sin teléfono' : '867 123 4567'}
        value={field.value}
        onChange={(_, e) => field.onChange(e)}
        options={client ? own : found.map((c) => ({ client: c }))}
        optionKey={(o) => ('own' in o ? o.own.phone : o.client.id)}
        renderOption={(o) =>
          'own' in o ? (
            <>
              <span className="font-mono text-lg whitespace-nowrap">
                {formatPhone(o.own.phone)}
              </span>
              <span className="ml-auto pl-4 text-right text-sm text-muted-foreground">
                {o.note}
              </span>
            </>
          ) : (
            <ClientOption client={o.client} query={phone} />
          )
        }
        onChoose={(o) => {
          if ('client' in o) return onChooseClient?.(o.client)
          const next = choosePhone(state, o.own)
          set(next)
          onChoosePhone?.(next)
        }}
        // Sin nombre, un pedazo del teléfono es para buscar de quién es: basta con Enter
        autoHighlight={!client && state.name.trim() === '' && !byPhone.searching}
        countNote={found.length > 0 ? countNote(byPhone, '') : null}
        footer={
          own.length > 0 && (
            <p className={LIST_NOTE}>¿Es otro? Escríbelo: se guarda junto con los que ya tiene.</p>
          )
        }
        onEnter={() => {
          if (phoneSettled(state)) onEnter?.()
        }}
        listClassName={client ? OWN_LIST : PHONE_LIST}
      />
      <div className="flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1">
        <Hint id={hintId} ok={phoneComplete(state)}>
          {phoneHint(state)}
        </Hint>
        {/* También en uno ya registrado: si se guardó mal, los avisos no llegan */}
        {allowNone && phone === '' && canHaveNoPhone(state) ? (
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <Checkbox
              checked={state.noPhone}
              onCheckedChange={(v) => {
                set((s) => setNoPhone(s, v === true))
                if (v !== true) inputRef?.current?.focus()
              }}
            />
            No tiene teléfono
          </label>
        ) : (
          !phoneOwner(state) && (
            <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <Checkbox
                checked={isUS}
                onCheckedChange={(v) => set((s) => ({ ...s, isUS: v === true }))}
              />
              Es de Estados Unidos (+1)
            </label>
          )
        )}
      </div>
    </div>
  )
}

/** Los números del cliente que tienen lo escrito. Con uno solo no hay nada que elegir. */
function ownPhones(client: ClientRecord, typed: string): PhoneOption[] {
  const phones = clientPhones(client)
  if (phones.length < 2) return []
  return phones
    .map((own) => ({
      own,
      note: [
        own.isUS && '+1',
        own.phone === client.phone && 'Principal',
        own.phone === lastPhone(client) && 'Último que se usó'
      ]
        .filter(Boolean)
        .join(' · ')
    }))
    .filter((o) => o.own.phone.includes(typed))
}

function phoneHint(state: NoteClient): string {
  const { client, phone, isUS } = state
  if (state.noPhone) return 'No se le avisa por WhatsApp. Se le puede agregar después.'
  if (phone === '') return 'Aquí se le avisa por WhatsApp'
  const missing = PHONE_LENGTH - phone.length
  if (missing > 0) {
    const text = missing === 1 ? 'falta 1 dígito' : `faltan ${missing} dígitos`
    if (client && state.phoneFilled) return `Su número está incompleto: ${text}`
    return text.charAt(0).toUpperCase() + text.slice(1)
  }
  if (!client || phoneOwner(state)) return '✓ Teléfono completo'
  if (!isTheirPhone(state)) return `✓ Nuevo: se guarda junto con ${formatPhone(client.phone)}`
  const count = clientPhones(client).length
  const from = isUS ? ' (+1)' : ''
  return count > 1
    ? `✓ Registrado${from}. Tiene ${count}: da clic para verlos`
    : `✓ Es el que tiene registrado${from}`
}

function Hint({
  id,
  ok,
  error,
  children
}: Readonly<{ id: string; ok?: boolean; error?: boolean; children: ReactNode }>): ReactElement {
  return (
    <p
      id={id}
      aria-live="polite"
      className={cn(
        'text-sm',
        ok ? 'text-success' : error ? 'text-destructive' : 'text-muted-foreground'
      )}
    >
      {children}
    </p>
  )
}

/** El teléfono es de otro cliente: se avisa y se deja seguir. */
export function OtherOwner({
  state: { client, name },
  owner,
  onSame
}: Readonly<{ state: NoteClient; owner: ClientRecord; onSame?: () => void }>): ReactElement {
  const typed = name.trim()
  return (
    <InfoBar
      tone="warning"
      title={`Este teléfono es de ${owner.name}.`}
      action={
        onSame && (
          <Button variant="outline" size="sm" onClick={onSame}>
            {client ? 'Es esa persona' : 'Es la misma persona'}
          </Button>
        )
      }
    >
      {client
        ? 'Se usa solo para los avisos de esta nota; sigue siendo suyo.'
        : typed && `La nota queda a nombre de ${typed}, en la ficha de ${owner.name}.`}
    </InfoBar>
  )
}
