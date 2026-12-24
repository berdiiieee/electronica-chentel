import { useCallback, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react'
import {
  ChevronDown,
  CirclePlus,
  Gamepad2,
  Laptop,
  Microwave,
  Pencil,
  PcCase,
  PlugZap,
  Smartphone,
  Speaker,
  Tablet,
  Trash2,
  Tv
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Autocomplete } from '@/components/common/Autocomplete'
import { ChoiceChips, type ChoiceOption } from '@/components/common/ChoiceChips'
import { ListAutocomplete } from '@/components/common/ListAutocomplete'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { normalizeText } from '@/lib/format'
import { listEdit } from '@/lib/hidden-suggestions'
import { useLiveRefresh } from '@/lib/system'
import { useDeviceResolver, type DraftItem } from './draft-item'
import type { DeviceSuggestions, DeviceTypeResponse } from '@/types'

/** Botones grandes: los aparatos que más llegan al taller (valor = nombre en el catálogo). */
const DEVICE_TILES: ChoiceOption[] = [
  { value: 'TV / Television', label: 'TV', icon: Tv },
  { value: 'Smartphone', label: 'Celular', icon: Smartphone },
  { value: 'Laptop', label: 'Laptop', icon: Laptop },
  { value: 'PC', label: 'PC', icon: PcCase },
  { value: 'Tablet', label: 'Tablet', icon: Tablet },
  { value: 'Consola', label: 'Consola', icon: Gamepad2 },
  { value: 'Bocina / Altavoz', label: 'Bocina', icon: Speaker },
  { value: 'Microondas', label: 'Microondas', icon: Microwave },
  { value: 'Cargador / Fuente', label: 'Cargador / Fuente', icon: PlugZap }
]
const OTHER_TILE = '__otro__'
const QUICK_CHIPS = 8

interface DeviceCardProps {
  item: DraftItem
  /** Letra (A, B…) si la nota tiene varios aparatos; null con uno solo */
  letter: string | null
  deviceTypes: DeviceTypeResponse[]
  /** Se quitó (o regresó) un aparato de la lista: hay que volver a pedirla */
  onDeviceTypesChange: () => void
  onChange: (patch: Partial<DraftItem>) => void
  onRemove?: () => void
  /** A dónde pasar el foco al terminar la falla (normalmente "Guardar") */
  onDefectDone: () => void
  /** Recibe el campo del aparato (para poner el foco ahí desde afuera) */
  onDeviceInput?: (el: HTMLInputElement | null) => void
  /** Número de la primera sección (2 con la nota normal) */
  firstNumber: number
}

/**
 * Datos de un aparato: tipo (botones grandes o escrito, con sinónimos), marca y
 * falla con las más usadas, y "Más datos". Con un solo aparato se ve igual que
 * siempre; con varios, cada tarjeta lleva su letra y un botón "Quitar".
 */
export function DeviceCard({
  item,
  letter,
  deviceTypes,
  onDeviceTypesChange,
  onChange,
  onRemove,
  onDefectDone,
  onDeviceInput,
  firstNumber
}: Readonly<DeviceCardProps>): ReactElement {
  const [suggestionsFor, setSuggestionsFor] = useState<{
    key: string
    data: DeviceSuggestions
  } | null>(null)
  const [localDeviceInput, setLocalDeviceInput] = useState<HTMLInputElement | null>(null)
  const [brandInput, setBrandInput] = useState<HTMLInputElement | null>(null)
  const [defectInput, setDefectInput] = useState<HTMLInputElement | null>(null)

  const resolveDevice = useDeviceResolver(deviceTypes)
  const officialDevice = resolveDevice(item.deviceType)
  const deviceKey = officialDevice ?? item.deviceType.trim()
  const tileValue = DEVICE_TILES.some((t) => t.value === officialDevice) ? officialDevice : null

  const deviceNames = useMemo(
    () => deviceTypes.filter((d) => !d.hidden).map((d) => d.name),
    [deviceTypes]
  )
  /** También se encuentra por sus sinónimos: "tele" → "TV / Television" */
  const deviceSearchText = useCallback(
    (name: string): string => {
      const type = deviceTypes.find((d) => d.name === name)
      return [name, ...(type?.synonyms.map((s) => s.name) ?? [])].join(' ')
    },
    [deviceTypes]
  )

  // Marcas y fallas más usadas para el aparato elegido
  const loadSuggestions = useCallback((): void => {
    if (!deviceKey) return
    api<DeviceSuggestions>(`/device-types/${encodeURIComponent(deviceKey)}/suggestions`)
      .then((data) => setSuggestionsFor({ key: deviceKey, data }))
      .catch(() => undefined)
  }, [deviceKey])
  useEffect(() => {
    const timer = setTimeout(loadSuggestions, 200)
    return () => clearTimeout(timer)
  }, [loadSuggestions])
  // Quitaron algo de estas listas en otro aparato de la nota, o en la otra PC
  useLiveRefresh(['HiddenSuggestion'], loadSuggestions)
  const suggestions = deviceKey && suggestionsFor?.key === deviceKey ? suggestionsFor.data : null

  // Clic derecho: quitar algo de cada lista
  const removed = suggestions?.hidden
  const editDevices = listEdit(
    { list: 'device' },
    deviceTypes.filter((d) => d.hidden).map((d) => d.name),
    onDeviceTypesChange
  )
  const editBrands = listEdit(
    { list: 'brand', device: deviceKey },
    removed?.brands,
    loadSuggestions
  )
  const editDefects = listEdit(
    { list: 'defect', device: deviceKey },
    removed?.defects,
    loadSuggestions
  )
  const editAccessories = listEdit(
    { list: 'accessory', device: deviceKey },
    removed?.accessories,
    loadSuggestions
  )

  function changeDevice(text: string): void {
    const before = resolveDevice(item.deviceType) ?? item.deviceType.trim()
    const after = resolveDevice(text) ?? text.trim()
    if (normalizeText(before) !== normalizeText(after))
      onChange({ deviceType: text, brand: '', defect: '' })
    else onChange({ deviceType: text })
  }

  function pickDeviceTile(value: string): void {
    if (value === OTHER_TILE) {
      changeDevice('')
      localDeviceInput?.focus()
      return
    }
    changeDevice(value)
    setTimeout(() => brandInput?.focus(), 0)
  }

  const setDeviceRef = (el: HTMLInputElement | null): void => {
    setLocalDeviceInput(el)
    onDeviceInput?.(el)
  }

  const brandChips = (suggestions?.brands ?? []).slice(0, QUICK_CHIPS)
  const defectChips = (suggestions?.defects ?? []).slice(0, QUICK_CHIPS)
  const accessories = suggestions?.accessories ?? []
  const idPrefix = `item-${item.key}`

  const body = (
    <>
      <Section
        number={letter ? null : firstNumber}
        title="Equipo"
        done={!!item.deviceType.trim() && !!item.brand.trim()}
        flat={!!letter}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2.5">
            <Label>¿Qué aparato es? *</Label>
            <ChoiceChips
              variant="tile"
              label="Tipo de aparato"
              options={[...DEVICE_TILES, { value: OTHER_TILE, label: 'Otro…', icon: CirclePlus }]}
              value={tileValue}
              onChange={pickDeviceTile}
            />
            <Autocomplete
              aria-label="Tipo de aparato"
              inputRef={setDeviceRef}
              value={item.deviceType}
              onChange={changeDevice}
              suggestions={deviceNames}
              edit={editDevices}
              searchText={deviceSearchText}
              placeholder="…o escribe el aparato (ej. tele, cel, freidora)"
              onEnter={(value) => {
                const official = resolveDevice(value)
                if (official) onChange({ deviceType: official })
                brandInput?.focus()
              }}
              newHint={(v) => {
                const official = resolveDevice(v)
                return official
                  ? `Se guardará como “${official}”`
                  : `“${v}” se agregará como aparato nuevo`
              }}
            />
          </div>

          <div className="flex flex-col gap-2.5">
            <Label htmlFor={`${idPrefix}-brand`}>Marca *</Label>
            {brandChips.length > 0 && (
              <ChoiceChips
                label="Marcas más usadas"
                options={brandChips.map((b) => ({ value: b, label: b }))}
                value={item.brand}
                onChange={(v) => {
                  onChange({ brand: v })
                  setTimeout(() => defectInput?.focus(), 0)
                }}
                onRemove={editBrands.remove}
              />
            )}
            <Autocomplete
              id={`${idPrefix}-brand`}
              inputRef={setBrandInput}
              value={item.brand}
              onChange={(v) => onChange({ brand: v })}
              suggestions={suggestions?.brands ?? []}
              edit={editBrands}
              placeholder={brandChips.length > 0 ? '…o escribe la marca' : 'Escribe la marca'}
              onEnter={() => defectInput?.focus()}
              newHint={(v) => `“${v}” se agregará como marca nueva`}
            />
          </div>
        </div>
      </Section>

      <Section
        number={letter ? null : firstNumber + 1}
        title="Falla"
        done={!!item.defect.trim()}
        flat={!!letter}
      >
        <div className="flex flex-col gap-2.5">
          <Label htmlFor={`${idPrefix}-defect`}>¿Qué falla tiene? *</Label>
          {defectChips.length > 0 && (
            <ChoiceChips
              label="Fallas más comunes"
              options={defectChips.map((d) => ({ value: d, label: d }))}
              value={item.defect}
              onChange={(v) => {
                onChange({ defect: v })
                setTimeout(onDefectDone, 0)
              }}
              onRemove={editDefects.remove}
            />
          )}
          <Autocomplete
            id={`${idPrefix}-defect`}
            inputRef={setDefectInput}
            value={item.defect}
            onChange={(v) => onChange({ defect: v })}
            suggestions={suggestions?.defects ?? []}
            edit={editDefects}
            placeholder={defectChips.length > 0 ? '…o describe la falla' : 'Describe la falla'}
            onEnter={onDefectDone}
            newHint={(v) => `“${v}” se agregará como falla nueva`}
          />
        </div>
      </Section>

      {/* Lo que deja junto con el aparato: se le regresa al entregar */}
      <Section
        number={null}
        title="¿Dejó algo más con el aparato?"
        hint="Opcional"
        done={!!item.accessories.trim()}
        flat={!!letter}
      >
        <ListAutocomplete
          id={`${idPrefix}-accessories`}
          aria-label="Lo que dejó con el aparato"
          value={item.accessories}
          onChange={(v) => onChange({ accessories: v })}
          suggestions={accessories}
          edit={editAccessories}
          heading="Lo más común con este aparato"
          placeholder={
            accessories.length > 0
              ? `Ej. ${accessories.slice(0, 3).join(', ')}`
              : 'Ej. cargador, control, funda'
          }
          onEnter={onDefectDone}
        />
      </Section>

      <section
        className={cn(
          letter ? 'border-t border-border' : 'rounded-2xl border border-border bg-card'
        )}
      >
        <button
          type="button"
          aria-expanded={item.moreOpen}
          onClick={() => onChange({ moreOpen: !item.moreOpen })}
          className="flex w-full cursor-pointer items-center gap-3 px-6 py-4 text-left"
        >
          <span className="text-lg font-bold text-foreground">Más datos</span>
          <span className="text-base text-muted-foreground">
            Modelo, serie, costo de revisión y notas (opcional)
          </span>
          <ChevronDown
            className={cn(
              'ml-auto size-6 text-muted-foreground transition-transform',
              item.moreOpen && 'rotate-180'
            )}
            aria-hidden
          />
        </button>
        {item.moreOpen && (
          <div className="flex flex-col gap-5 border-t border-border px-6 py-5">
            <div className="grid grid-cols-3 gap-5">
              <Field label="Modelo" htmlFor={`${idPrefix}-model`}>
                <Input
                  id={`${idPrefix}-model`}
                  value={item.model}
                  onChange={(e) => onChange({ model: e.target.value })}
                  placeholder="Ej. UN50TU7000"
                />
              </Field>
              <Field label="Número de serie" htmlFor={`${idPrefix}-serial`}>
                <Input
                  id={`${idPrefix}-serial`}
                  value={item.serialNumber}
                  onChange={(e) => onChange({ serialNumber: e.target.value })}
                />
              </Field>
              <Field label="Costo de revisión" htmlFor={`${idPrefix}-cost`}>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base text-muted-foreground">
                    $
                  </span>
                  <Input
                    id={`${idPrefix}-cost`}
                    type="number"
                    min="0"
                    step="1"
                    className="pl-7"
                    value={item.estimatedCost}
                    onChange={(e) => onChange({ estimatedCost: e.target.value })}
                    placeholder="0"
                  />
                </div>
              </Field>
            </div>
            <div className="flex flex-col gap-2.5">
              <Label htmlFor={`${idPrefix}-notes`}>Notas</Label>
              <Input
                id={`${idPrefix}-notes`}
                value={item.notes}
                onChange={(e) => onChange({ notes: e.target.value })}
                placeholder="Golpes, rayones, lo que dijo el cliente…"
              />
            </div>
          </div>
        )}
      </section>
    </>
  )

  // Un solo aparato: se ve como siempre (secciones sueltas)
  if (!letter) return body

  const summary = [item.deviceType, item.brand].filter((v) => v.trim()).join(' ')
  return (
    <section
      aria-label={`Aparato ${letter}`}
      className="shrink-0 overflow-hidden rounded-2xl border-2 border-border bg-card"
    >
      <header className="flex items-center gap-3 border-b border-border bg-secondary px-6 py-3">
        <span className="flex size-9 items-center justify-center rounded-full bg-foreground text-lg font-extrabold text-background">
          {letter}
        </span>
        <span className="text-lg font-bold text-foreground">Aparato {letter}</span>
        {item.collapsed && (
          <span className="truncate text-base text-muted-foreground">
            {summary || 'Sin datos'}
            {item.defect.trim() ? ` · ${item.defect}` : ''}
          </span>
        )}
        <div className="ml-auto flex shrink-0 gap-2">
          {item.collapsed && (
            <Button variant="outline" onClick={() => onChange({ collapsed: false })}>
              <Pencil aria-hidden /> Editar
            </Button>
          )}
          {onRemove && (
            <Button variant="outline" onClick={onRemove}>
              <Trash2 aria-hidden /> Quitar
            </Button>
          )}
        </div>
      </header>
      {!item.collapsed && body}
    </section>
  )
}

function Section({
  number,
  title,
  hint,
  done,
  flat,
  children
}: Readonly<{
  number: number | null
  title: string
  /** Texto gris junto al título ("Opcional") */
  hint?: string
  done: boolean
  flat?: boolean
  children: ReactNode
}>): ReactElement {
  return (
    <section
      className={cn(
        flat
          ? 'border-t border-border px-6 py-5 first:border-t-0'
          : 'rounded-2xl border border-border bg-card px-6 py-5'
      )}
    >
      <h2 className="mb-4 flex items-center gap-3 text-lg font-bold text-foreground">
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-full text-base font-bold',
            done ? 'bg-success text-white' : 'bg-secondary text-foreground'
          )}
          aria-hidden
        >
          {done ? '✓' : (number ?? '•')}
        </span>
        {title}
        {hint && <span className="text-base font-normal text-muted-foreground">{hint}</span>}
      </h2>
      {children}
    </section>
  )
}

function Field({
  label,
  htmlFor,
  children
}: Readonly<{ label: string; htmlFor: string; children: ReactNode }>): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}
