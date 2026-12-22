import { useState, type FormEvent } from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router"
import { ArrowLeft, SearchX } from "lucide-react"
import { getProducts, getStores, mutate, useData, useDataRefresh, type Product } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { VariantsSkeleton } from "@/components/domain/skeletons"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { FormError } from "@/features/stock/panel-dialog"
import { fill, plural } from "@/lib/format"
import { can } from "@/lib/permissions"
import { stockOf } from "@/lib/stock"
import copy from "./copy.json"
import { unitsOf, variantDrafts, variantsBody, variantsError, VariantsField, type VariantDraft } from "./variants"

const t = copy.variants

/** Variantes de un artículo: /catalogo/:sku/variantes. Al terminar se vuelve a donde se estaba. */
export default function Page() {
  const products = useData(getProducts)
  const { refreshing } = useDataRefresh()
  const { sku } = useParams()
  const navigate = useNavigate()
  const product = products.find(p => p.sku === sku)

  if (!product) {
    // Recién creado, puede no haber llegado todavía a la lista.
    if (refreshing) return <VariantsSkeleton />
    return (
      <>
        <PageHeader title={t.title} />
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          <EmptyState icon={SearchX} title={t.notFound.title} description={t.notFound.description} action={{ label: t.notFound.action, to: "/catalogo" }} />
        </div>
      </>
    )
  }
  const detail = `/catalogo?articulo=${encodeURIComponent(product.sku)}`
  if (!can("stock", "edit")) return <Navigate to={detail} replace />

  // Se viene de la ficha en Stock o en Catálogo. En la primera entrada del historial no hay a dónde volver.
  const leave = () => void (window.history.state?.idx > 0 ? navigate(-1) : navigate(detail, { replace: true }))

  return (
    <>
      <Button
        variant="link"
        className="mb-1 h-11 px-0"
        nativeButton={false}
        render={<Link to={detail} onClick={e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); leave() } }} />}
      >
        <ArrowLeft />{t.back}
      </Button>
      <PageHeader title={t.title} description={<>{product.name} · <span className="font-mono">{product.sku}</span></>} className="mb-4" />
      <UnsplitStock product={product} />
      <VariantsForm key={product.sku} product={product} onDone={leave} />
    </>
  )
}

/** Stock de antes de crear las variantes: cuánto es y dónde contarlo para repartirlo. */
function UnsplitStock({ product }: { product: Product }) {
  const stores = useData(getStores)
  const total = product.variants.length ? stockOf(product, null, null).onHand : 0
  if (total <= 0) return null
  const s = t.split
  return (
    <div className="mb-4 flex max-w-3xl flex-col gap-3 rounded-xl bg-warning-soft p-4 text-sm text-warning-ink">
      <div>
        <p className="font-medium">{fill(s.title[total === 1 ? 0 : 1], { n: total })}</p>
        <p className="text-[0.8125rem]">{s.description}</p>
      </div>
      {can("documents", "edit") && (
        <div className="flex flex-wrap gap-2">
          {stores.filter(store => store.active).map(store => {
            const n = stockOf(product, store.id, null).onHand
            return n > 0 && (
              <Button key={store.id} variant="warning" className="h-11 md:h-8" nativeButton={false} render={<Link to={`/documentos?${new URLSearchParams({ nuevo: "count", articulo: product.sku, hasta: store.id })}`} />}>
                {fill(s.count, { store: store.name, n })}
              </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function VariantsForm({ product, onDone }: { product: Product; onDone: () => void }) {
  const editPrice = can("prices", "edit")
  const [variants, setVariants] = useState(() => variantDrafts(product.variants))
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState("")
  const [removing, setRemoving] = useState<VariantDraft | null>(null)
  const stores = useData(getStores).filter(s => s.active)
  const problem = variantsError(variants)

  const remove = (variant: VariantDraft) => setVariants(list => list.filter(v => v.key !== variant.key))
  // Un renglón recién agregado y todavía vacío no tiene nada que perder.
  const askRemove = (variant: VariantDraft) => (variant.id === undefined && !variant.name.trim() ? remove(variant) : setRemoving(variant))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    // Las marcas de error se dibujan con `tried`: se espera a que estén.
    if (problem) return void requestAnimationFrame(() => document.querySelector<HTMLElement>("form [aria-invalid=true]")?.focus())
    setSaving(true)
    setFailure("")
    try {
      await mutate<Product>("PATCH", `/products/${encodeURIComponent(product.sku)}`, { variants: variantsBody(variants, editPrice) })
      onDone()
    } catch (error) {
      setFailure((error as Error).message)
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-4">
      <div className="rounded-xl bg-panel p-5 shadow-card ring-1 ring-foreground/10">
        <VariantsField value={variants} onChange={setVariants} onRemove={askRemove} stores={stores} disabled={saving} error={tried ? problem : ""} editPrice={editPrice} basePrice={product.price} />
      </div>
      <FormError>{failure}</FormError>
      <div className="flex gap-2 md:justify-end">
        <Button type="button" variant="neutral" className="h-11 max-md:flex-1 md:h-9" disabled={saving} onClick={onDone}>{t.cancel}</Button>
        <Button type="submit" variant="primary" className="h-11 max-md:flex-1 md:h-9" disabled={saving}>{saving ? t.saving : t.save}</Button>
      </div>
      <RemoveDialog
        variant={removing}
        onClose={() => setRemoving(null)}
        onRemove={remove}
        onDeactivate={variant => setVariants(list => list.map(v => (v.key === variant.key ? { ...v, active: false } : v)))}
      />
    </form>
  )
}

/** Con stock no se puede borrar: ofrece desactivarla. */
function RemoveDialog({ variant, onClose, onRemove, onDeactivate }: {
  variant: VariantDraft | null
  onClose: () => void
  onRemove: (variant: VariantDraft) => void
  onDeactivate: (variant: VariantDraft) => void
}) {
  const d = t.delete
  // La última se sigue viendo durante la animación de cierre.
  const [last, setLast] = useState(variant)
  if (variant && variant !== last) setLast(variant)
  const units = last ? unitsOf(last) : 0
  const confirm = (action: (variant: VariantDraft) => void) => () => {
    if (variant) action(variant)
    onClose()
  }
  return (
    <Dialog open={!!variant} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent role="alertdialog" showCloseButton={false}>
        <div className="flex flex-col gap-1.5">
          <DialogTitle className="text-base font-semibold wrap-anywhere">{fill(d.title, { name: last?.name.trim() || t.name })}</DialogTitle>
          <DialogDescription>{units > 0 ? fill(d.hasStock, { n: plural(units, t.unit[0], t.unit[1]) }) : d.description}</DialogDescription>
        </div>
        <div className="flex justify-end gap-2 max-sm:*:flex-1">
          <Button type="button" variant="neutral" className="h-11 md:h-9" onClick={onClose}>{d.cancel}</Button>
          {units === 0 ? <Button type="button" variant="delete" className="h-11 md:h-9" onClick={confirm(onRemove)}>{d.confirm}</Button>
          : last?.active && <Button type="button" variant="warning" className="h-11 md:h-9" onClick={confirm(onDeactivate)}>{d.deactivate}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
