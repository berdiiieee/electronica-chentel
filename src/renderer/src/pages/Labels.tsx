import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { useLocation } from 'react-router-dom'
import { Eraser, FileDown, Printer } from 'lucide-react'
import { ChoiceChips } from '@/components/common/ChoiceChips'
import { InfoBar } from '@/components/common/InfoBar'
import { Stepper } from '@/components/common/Stepper'
import { LabelFields } from '@/components/labels/LabelFields'
import { ProductPicker } from '@/components/labels/ProductPicker'
import { RecentLabels } from '@/components/labels/RecentLabels'
import { LABEL_ICONS } from '@/components/labels/label-icons'
import { pageClass } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'
import { withActivity } from '@/lib/activity'
import { api } from '@/lib/api'
import { joinEs } from '@/lib/format'
import { looksLikeComputer } from '@/lib/label-specs'
import {
  LABEL_KIND_NAME,
  MAX_COPIES,
  buildLabel,
  emptyForms,
  formsFromProduct,
  formsWith,
  idFormFrom,
  productChanges,
  withIdCode,
  type LabelDraft,
  type LabelForms,
  type LabelKind,
  type NoteLabel,
  type SavedLabel
} from '@/lib/labels'
import { useLiveRefresh } from '@/lib/system'
import { useLabelPreview } from '@/lib/use-label-preview'
import { cn } from '@/lib/utils'
import type { Product } from '@/types'

const KINDS = (Object.keys(LABEL_KIND_NAME) as LabelKind[]).map((value) => ({
  value,
  label: LABEL_KIND_NAME[value],
  icon: LABEL_ICONS[value]
}))
const KIND_KEY = 'chentel-label-kind'

function savedKind(): LabelKind {
  const v = localStorage.getItem(KIND_KEY)
  return KINDS.some((k) => k.value === v) ? (v as LabelKind) : 'price'
}

const errorText = (err: unknown): string | undefined =>
  err instanceof Error ? err.message : undefined

/**
 * Etiquetas a mano para la DYMO (28×89 mm): precio, laptop / PC, hotspot, ID y texto libre.
 * Se llena, se ve cómo va a salir y se imprime. Nada es obligatorio si no hace falta.
 */
export default function Labels(): ReactElement {
  const wantedProduct = (useLocation().state as { productId?: string } | null)?.productId
  const [kind, setKind] = useState<LabelKind>(savedKind)
  const [forms, setForms] = useState<LabelForms>(emptyForms)
  const [product, setProduct] = useState<Product | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  /** La nota con la que se llenó la etiqueta de ID, si se eligió una */
  const [note, setNote] = useState<NoteLabel | null>(null)
  const [recent, setRecent] = useState<SavedLabel[]>([])
  const [copies, setCopies] = useState(1)
  const [busy, setBusy] = useState(false)

  const { label, missing } = buildLabel(kind, forms)
  const preview = useLabelPreview(label)
  const fromProduct = kind === 'price' || kind === 'laptop'
  const changes = product && fromProduct ? productChanges(product, kind, forms) : null

  function chooseKind(next: LabelKind): void {
    setKind(next)
    localStorage.setItem(KIND_KEY, next)
  }

  function pickProduct(p: Product | null): void {
    setProduct(p)
    if (p) setForms((f) => formsFromProduct(f, p))
  }

  function pickNote(n: NoteLabel): void {
    setNote(n)
    setForms((f) => ({ ...f, id: idFormFrom(n) }))
  }

  /* ----------------------------- cargar ----------------------------- */

  // Si no se pueden leer, la pantalla sirve igual: solo no salen (nada depende de ellas)
  const loadRecent = useCallback(async (): Promise<void> => {
    try {
      setRecent(await api<SavedLabel[]>('/labels', { quiet: true }))
    } catch {
      setRecent([])
    }
  }, [])
  const loadProducts = useCallback(async (): Promise<void> => {
    try {
      setProducts(await api<Product[]>('/products', { quiet: true }))
    } catch {
      setProducts([])
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => {
      void loadRecent()
      void loadProducts()
    }, 0)
    return () => clearTimeout(t)
  }, [loadRecent, loadProducts])
  useLiveRefresh(['SavedLabel'], () => void loadRecent())
  useLiveRefresh(['Product', 'ProductSale'], () => void loadProducts())

  // "Etiqueta" en Mis productos: abre ya con ese producto
  useEffect(() => {
    if (!wantedProduct) return
    let cancelled = false
    api<Product>(`/products/${wantedProduct}`)
      .then((p) => {
        if (cancelled) return
        setProduct(p)
        setForms((f) => formsFromProduct(f, p))
        setKind(looksLikeComputer(p) ? 'laptop' : 'price')
      })
      .catch((err: unknown) => {
        if (!cancelled)
          toast({
            title: 'No se pudo abrir el producto',
            description: errorText(err),
            variant: 'destructive'
          })
      })
    return () => {
      cancelled = true
    }
  }, [wantedProduct])

  /* ---------------------------- imprimir ---------------------------- */

  async function print(what: LabelDraft, count: number): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await withActivity('Imprimiendo…', () =>
        window.chentel.printCustomLabel(what, count)
      )
      if (!res.ok) {
        if (!res.cancelled)
          toast({
            title: 'No se imprimió la etiqueta',
            description: res.error ?? 'Revisa que la impresora esté prendida y conectada.',
            variant: 'destructive'
          })
        return
      }
      toast({
        title:
          count === 1
            ? 'Etiqueta enviada a la impresora'
            : `${count} etiquetas enviadas a la impresora`
      })
      // Las copias eran para esta: la siguiente empieza otra vez en 1
      setCopies(1)
      try {
        setRecent(
          await api<SavedLabel[]>('/labels', {
            method: 'POST',
            body: JSON.stringify(what),
            quiet: true
          })
        )
      } catch (err) {
        toast({
          title: 'Se imprimió, pero no quedó en “Últimas etiquetas”',
          description: errorText(err)
        })
      }
    } finally {
      setBusy(false)
    }
  }

  async function savePdf(what: LabelDraft): Promise<void> {
    setBusy(true)
    try {
      const res = await withActivity('Guardando el PDF…', () =>
        window.chentel.saveCustomLabelPdf(what, copies)
      )
      if (res.ok) toast({ title: 'PDF guardado', description: res.path })
      else if (res.error)
        toast({ title: 'No se guardó el PDF', description: res.error, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  // Ctrl+Enter imprime desde cualquier campo (igual que guarda en Nueva nota)
  const printRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    printRef.current = () => {
      if (label) void print(label, copies)
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.repeat) return
      e.preventDefault()
      printRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /* ------------------------ producto y lista ------------------------ */

  async function saveToProduct(): Promise<void> {
    if (!product || !changes) return
    setBusy(true)
    try {
      const updated = await api<Product>(`/products/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify(changes.patch)
      })
      setProduct(updated)
      toast({ title: 'Guardado en Mis productos', description: joinEs(changes.names) })
    } catch (err) {
      toast({
        title: 'No se guardó en Mis productos',
        description: errorText(err),
        variant: 'destructive'
      })
    } finally {
      setBusy(false)
    }
  }

  function use(saved: SavedLabel): void {
    setProduct(null)
    setNote(null)
    setForms((f) => formsWith(f, saved.label))
    chooseKind(saved.label.kind)
    document.querySelector('main')?.scrollTo({ top: 0 })
  }

  async function forget(saved: SavedLabel): Promise<void> {
    try {
      setRecent(await api<SavedLabel[]>(`/labels/${saved.id}`, { method: 'DELETE' }))
      toast({ title: 'Etiqueta quitada de la lista' })
    } catch (err) {
      toast({
        title: 'No se pudo quitar',
        description: errorText(err),
        variant: 'destructive'
      })
    }
  }

  function clear(): void {
    setForms((f) => ({ ...f, [kind]: emptyForms()[kind] }))
    if (fromProduct) setProduct(null)
    if (kind === 'id') setNote(null)
    setCopies(1)
  }

  return (
    <div className={pageClass('detail')}>
      <ChoiceChips
        label="Tipo de etiqueta"
        variant="tile"
        options={KINDS}
        value={kind}
        onChange={(v) => chooseKind(v as LabelKind)}
      />

      <div className="@container/labels">
        <div className="grid items-start gap-5 @min-[60rem]/labels:grid-cols-[minmax(0,1fr)_30rem]">
          <section
            aria-label={`Datos de la etiqueta: ${LABEL_KIND_NAME[kind]}`}
            className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6"
          >
            {fromProduct && (
              <ProductPicker products={products} product={product} onPick={pickProduct} />
            )}
            <LabelFields
              key={kind}
              kind={kind}
              forms={forms}
              onChange={(k, patch) => setForms((f) => ({ ...f, [k]: { ...f[k], ...patch } }))}
              onIdChange={(code) => setForms((f) => ({ ...f, id: withIdCode(f.id, code, note) }))}
              onPickNote={pickNote}
            />
            {changes && changes.names.length > 0 && (
              <InfoBar
                live={false}
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void saveToProduct()}
                  >
                    Guardar en el producto
                  </Button>
                }
              >
                Si quieres, guarda también en Mis productos: {joinEs(changes.names)}.
              </InfoBar>
            )}
            <Button variant="ghost" size="sm" className="self-start" onClick={clear}>
              <Eraser aria-hidden /> Limpiar
            </Button>
          </section>

          <section
            aria-label="Imprimir"
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6"
          >
            <p className="text-sm font-semibold text-muted-foreground">Así va a salir:</p>
            <div className="flex aspect-[3.5/1.125] w-full items-center justify-center overflow-hidden rounded-md bg-white shadow-sm ring-1 ring-black/10">
              {preview.img ? (
                <img
                  src={preview.img}
                  alt="Vista previa de la etiqueta"
                  className={cn(
                    'block size-full transition-opacity',
                    preview.drawing && 'opacity-50'
                  )}
                />
              ) : (
                <p className="px-6 text-center text-base text-muted-foreground" role="status">
                  {missing
                    ? `Escribe ${missing} para ver la etiqueta`
                    : preview.failed
                      ? 'No se pudo dibujar la vista previa'
                      : 'Dibujando…'}
                </p>
              )}
            </div>
            <Button
              size="lg"
              className="h-16 text-xl"
              disabled={busy || !label}
              title="Imprimir (Ctrl+Enter)"
              onClick={() => label && void print(label, copies)}
            >
              <Printer className="size-6" aria-hidden />
              {busy
                ? 'Un momento…'
                : copies === 1
                  ? 'Imprimir etiqueta'
                  : `Imprimir ${copies} etiquetas`}
            </Button>
            <div className="flex items-center justify-between gap-3 text-base">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">Copias:</span>
                <Stepper
                  size="sm"
                  label="copias"
                  value={copies}
                  disabled={busy}
                  canDown={copies > 1}
                  canUp={copies < MAX_COPIES}
                  onStep={(d) => setCopies((c) => Math.min(MAX_COPIES, Math.max(1, c + d)))}
                />
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy || !label}
                onClick={() => label && void savePdf(label)}
              >
                <FileDown aria-hidden /> Guardar como PDF
              </Button>
            </div>
          </section>
        </div>
      </div>

      <RecentLabels
        labels={recent}
        busy={busy}
        onPrint={(s) => void print(s.label, 1)}
        onUse={use}
        onForget={(s) => void forget(s)}
      />
    </div>
  )
}
