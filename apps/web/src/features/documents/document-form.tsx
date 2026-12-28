// Alta de un documento de stock. Es una pantalla y no un diálogo: en el teléfono el teclado no tapa la lista y
// el botón "atrás" funciona.
import { useEffect, useState, type FormEvent } from "react"
import { Link } from "react-router"
import { ArrowLeft, Info } from "lucide-react"
import { getDocuments, getOrders, getProducts, getStores, newRequestId, useData, type ApiError, type DocumentType, type Product, type StockDocument } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { PageHeader } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Choice, FormField } from "@/components/domain/form-fields"
import { FormError } from "@/features/stock/panel-dialog"
import { ItemEditor, type DraftItem, type ItemNote } from "@/features/stock/item-editor"
import { findProduct } from "@/lib/codes"
import { fill } from "@/lib/format"
import { useMyStore } from "@/lib/my-store"
import { createDocument, shortages, stockOf, variantChoices } from "@/lib/stock"
import { dismissToast, toast, useToasts } from "@/lib/toast"
import { lineKey } from "@/features/orders/order-rules"
import copy from "./copy.json"
import { bestOrigin, pendingNeeds, type Need } from "./transfer-plan"

const t = copy.form
/** Datos con los que arranca el formulario, según la URL (?articulo, ?pedido, ?desde, ?hasta). */
function useInitial(type: DocumentType, params: URLSearchParams) {
  const products = useData(getProducts)
  const stores = useData(getStores).filter(s => s.active)
  const orders = useData(getOrders)
  const documents = useData(getDocuments)
  const [myStore] = useMyStore()
  const storeParam = (key: string) => stores.find(s => s.id === params.get(key))?.id ?? ""

  const order = type === "transfer" ? orders.find(o => o.id === Number(params.get("pedido"))) : undefined
  const product = findProduct(products, params.get("articulo") ?? "")
  let fromStoreId = storeParam("desde")
  let toStoreId = order?.storeId || storeParam("hasta")
  const choices = product ? variantChoices(product, type === "entry") : []
  // Un conteo arranca con todas las variantes, y con lo que no se repartió en cero: al guardar queda repartido.
  const variants = !!product?.variants.length
  let items: DraftItem[] =
    type === "count" ? choices.map(c => ({ sku: product!.sku, variantId: c.id, quantity: variants && c.id === null ? 0 : null }))
    : choices.length === 1 ? [{ sku: product!.sku, variantId: choices[0].id, quantity: 1 }]
    : []

  if (type === "entry" || type === "count") toStoreId ||= myStore
  if (type === "exit" || (type === "transfer" && !toStoreId)) fromStoreId ||= myStore
  // Con dos tiendas, la otra punta del traslado es la que queda.
  if (type === "transfer" && !toStoreId && stores.length === 2) toStoreId = stores.find(s => s.id !== fromStoreId)?.id ?? ""

  let needs: Need[] = []
  if (type === "transfer" && toStoreId) {
    needs = order
      ? pendingNeeds(shortages(order, products), documents, order.id)
      : product ? choices
          .map(c => ({ sku: product.sku, variantId: c.id, missing: -stockOf(product, toStoreId, c.id).available }))
          .flatMap(n => (n.missing > 0 ? [n] : choices.length === 1 ? [{ ...n, missing: 1 }] : []))
      : []
    const origins = fromStoreId ? [fromStoreId] : stores.map(s => s.id)
    const best = bestOrigin(needs, products, origins.filter(id => id !== toStoreId))
    if (best) {
      fromStoreId = best.storeId
      items = best.items
    }
  }
  return { order, needs, fromStoreId, toStoreId, items, query: product && !items.length ? product.sku : "" }
}

export function DocumentForm({ type, params, onDone }: { type: DocumentType; params: URLSearchParams; onDone: (document: StockDocument) => void }) {
  const products = useData(getProducts)
  const stores = useData(getStores).filter(s => s.active)
  const [initial] = useState(useInitial(type, params))
  const { order, needs } = initial
  const [fromStoreId, setFromStoreId] = useState(initial.fromStoreId)
  const [toStoreId, setToStoreId] = useState(initial.toStoreId)
  const [items, setItems] = useState(initial.items)
  const [notes, setNotes] = useState("")
  const [requestId] = useState(newRequestId) // uno por formulario: reintentar no duplica
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState("")

  // Sin señal, el aviso "No se pudo actualizar" queda sobre el botón de reintentar en el teléfono. Lo mismo ya se
  // lee al lado del botón. Sobra el día que los avisos del teléfono salgan arriba (components/layout/notifications.tsx).
  const toasts = useToasts()
  useEffect(() => {
    if (failure) toasts.forEach(x => dismissToast(x.id))
  }, [failure, toasts])

  const hasFrom = type === "exit" || type === "transfer"
  const hasTo = type !== "exit"

  const note = (product: Product, variantId: number | null, quantity: number | null): ItemNote | null => {
    const from = hasFrom && fromStoreId ? stockOf(product, fromStoreId, variantId).available : null
    if (from !== null) {
      const n = Math.max(0, from)
      if ((quantity ?? 0) > n) return { text: fill(n === 1 ? t.onlyAvailable : t.onlyAvailableMany, { n }), error: true }
      const missing = needs.find(x => lineKey(x) === lineKey({ sku: product.sku, variantId }))?.missing
      return { text: [fill(t.available, { n }), ...(missing ? [fill(t.missing, { n: missing })] : [])].join(" · ") }
    }
    if (hasFrom || !toStoreId) return null
    const { onHand } = stockOf(product, toStoreId, variantId)
    if (type === "entry") return { text: fill(t.onHand, { n: onHand }) }
    const difference = quantity === null ? 0 : quantity - onHand
    return { text: fill(difference ? t.difference : t.system, { n: onHand, d: difference > 0 ? `+${difference}` : `−${-difference}` }) }
  }

  const errors = {
    from: hasFrom && !fromStoreId ? t.errors.store : "",
    to: hasTo && !toStoreId ? t.errors.store : type === "transfer" && toStoreId === fromStoreId ? t.errors.same : "",
    items: !items.length
      ? t.errors.items
      : items.some(i => i.quantity === null || (i.quantity === 0 && type !== "count"))
        ? t.errors.quantity
        : items.some(i => { const p = products.find(x => x.sku === i.sku); return p && note(p, i.variantId ?? null, i.quantity)?.error })
          ? t.errors.available
          : "",
  }

  const problem = errors.from || errors.to || errors.items

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    if (problem) return
    setSaving(true)
    setFailure("")
    try {
      const document = await createDocument({
        requestId,
        type,
        ...(hasFrom && { fromStoreId }),
        ...(hasTo && { toStoreId }),
        ...(order && { orderId: order.id }),
        ...(notes.trim() && { notes: notes.trim() }),
        items: items as (DraftItem & { quantity: number })[],
      })
      // El servidor ya tenía este `requestId`: se cortó la señal en un intento anterior y después cambió la lista.
      const same = document.items.length === items.length && items.every(i => document.items.some(x => lineKey(x) === lineKey({ sku: i.sku, variantId: i.variantId ?? null }) && x.quantity === i.quantity))
        && (!hasFrom || document.fromStoreId === fromStoreId) && (!hasTo || document.toStoreId === toStoreId)
      if (!same) toast.warning(fill(t.savedBefore, { number: document.number }), { description: t.savedBeforeDescription, duration: 20_000 })
      onDone(document)
    } catch (error) {
      setFailure((error as ApiError).message)
      setSaving(false)
    }
  }

  const options = stores.map(s => ({ value: s.id, label: s.name }))
  const storeField = (id: "from" | "to", value: string, onChange: (id: string) => void) => (
    <FormField id={`d-${id}`} label={type === "transfer" ? t[id] : t.store} error={tried ? errors[id] : ""}>
      <Choice
        id={`d-${id}`}
        value={value}
        onChange={onChange}
        options={options}
        placeholder={t.choose}
        invalid={tried && !!errors[id]}
        className="w-full text-base data-[size=default]:h-11 md:text-sm"
      />
    </FormField>
  )

  const total = needs.reduce((n, x) => n + x.missing, 0)
  const covered = initial.items.reduce((n, i) => n + (i.quantity ?? 0), 0)
  const orderValues = order && { number: order.number, customer: order.customerName, n: covered, total }
  const orderNotice = orderValues && (!total ? t.covered : !covered ? t.uncovered : covered < total ? t.partial : "")

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-2xl">
      <Button variant="link" className="mb-1 h-11 px-0" nativeButton={false} render={<Link to="/documentos" />}><ArrowLeft />{t.back}</Button>
      <PageHeader title={copy.newTitle[type]} description={orderValues ? fill(t.forOrder, orderValues) : copy.newHint[type]} className="mb-4" />

      {orderNotice && (
        <p role="status" className="mb-4 flex gap-2.5 rounded-xl bg-warning-soft p-3.5 text-sm text-warning-ink">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {fill(orderNotice, orderValues)}
        </p>
      )}

      {/* Los resultados del buscador se abren encima: la tarjeta no puede recortarlos. */}
      <ContentCard title={t.detail} className="overflow-visible" bodyClassName="max-h-none">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {hasFrom && storeField("from", fromStoreId, setFromStoreId)}
            {hasTo && storeField("to", toStoreId, setToStoreId)}
          </div>
          <ItemEditor products={products} items={items} onChange={setItems} choices={p => variantChoices(p, type === "entry")} initialQuery={initial.query} note={note} count={type === "count"} invalid={tried} />
          <FormField id="d-notes" label={t.notes}>
            <Textarea id="d-notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder={t.notesPlaceholder[type]} maxLength={2000} />
          </FormField>
        </div>
      </ContentCard>

      {/* Al alcance del pulgar, arriba de la barra inferior del teléfono. */}
      <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 mt-4 flex flex-col gap-2 md:bottom-4">
        <FormError>{(tried && problem) || failure}</FormError>
        <Button type="submit" variant="primary" disabled={saving} className="h-12 w-full text-base shadow-card disabled:opacity-100">
          {saving ? t.saving : t.save[type]}
        </Button>
      </div>
    </form>
  )
}
