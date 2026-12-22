// Escanear: el lector siempre a la vista y, abajo, lo que pasa con lo leído.
import { useState } from "react"
import { useSearchParams } from "react-router"
import { ScanLine, ScanSearch, Store as StoreIcon } from "lucide-react"
import { getDocuments, getOrders, getProducts, getStores, newRequestId, useData, type DocumentType, type Product, type StockDocument } from "@/api"
import { EmptyState, type EmptyAction } from "@/components/domain/empty-state"
import { ScannerView } from "@/components/scanner/scanner-view"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { LabelsPanel } from "@/features/stock/labels"
import { PanelDialog } from "@/features/stock/panel-dialog"
import { ProductForm } from "@/features/stock/product-form"
import { findProduct, parseCode, targetFromParams, type ScanTarget } from "@/lib/codes"
import { DOCUMENT_ICONS } from "@/lib/document-icons"
import { fill } from "@/lib/format"
import { useMyStore } from "@/lib/my-store"
import { isAdmin } from "@/lib/session"
import copy from "./copy.json"
import { DesktopTools } from "./desktop-tools"
import { DraftView } from "./draft-view"
import { addUnit, pending, unsaved, type Picked } from "./lines"
import { NotFound, type Say } from "./parts"
import { documentPickKey, DocumentView, orderPickKey, OrderView, pickLines } from "./pick-view"
import { VariantPicker } from "./variant-picker"
import { ProductView, UnknownCode } from "./product-view"
import { newDraft, useScanSession, type Draft, type Mode } from "./use-scan-session"
import { itemLabel, lineKey, unitsBySku } from "@/features/orders/order-rules"
import { variantChoices, type VariantChoice } from "@/lib/stock"
import { can } from "@/lib/permissions"

const MODES = Object.keys(copy.modes) as Mode[]
const PARAM = { product: "articulo", order: "pedido", document: "documento" } as const

/** Celular o tablet: se apunta con la cámara. */
const TOUCH = window.matchMedia("(pointer: coarse)").matches

export default function ScanPage() {
  const products = useData(getProducts)
  const orders = useData(getOrders)
  const documents = useData(getDocuments)
  const stores = useData(getStores).filter(s => s.active)
  const [myStore, setMyStore] = useMyStore()
  const [session, setSession] = useScanSession()
  const [params, setParams] = useSearchParams()
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  /** Código que nadie cargó, leído mientras se arma una lista. */
  const [unknown, setUnknown] = useState<string | null>(null)
  /** Artículo leído del que falta decir la variante. */
  const [choosing, setChoosing] = useState<Product | null>(null)
  /** Cómo terminó la última lista: se muestra en la lista vacía, donde no tapa nada. */
  const [finished, setFinished] = useState<{ title: string; action: EmptyAction } | null>(null)

  /** Artículo del que se imprimen etiquetas. */
  const [label, setLabel] = useState<string | null>(null)
  /** Código del artículo que se está creando. */
  const [creating, setCreating] = useState<string | null>(null)

  const target = targetFromParams(params)
  // Las listas (ingreso, salida, conteo, traslado) son documentos: sin ese permiso, solo se consulta.
  const lists = can("documents", "edit")
  const mode = target || !lists ? "consult" : session.mode
  const product = target?.kind === "product" ? findProduct(products, target.code) : undefined
  const order = target?.kind === "order" ? orders.find(o => o.id === target.id) : undefined
  const doc = target?.kind === "document" ? documents.find(d => d.id === target.id) : undefined
  const pickKey = order ? orderPickKey(order) : doc ? documentPickKey(doc) : null
  const picked = (pickKey && session.picks[pickKey]) || {}

  const say: Say = (ok, text) => {
    setResult({ ok, text })
    return ok
  }

  // "Atrás" vuelve a donde se estaba antes de escanear, no a cada cosa leída.
  const open = (next: ScanTarget) => setParams({ [PARAM[next.kind]]: String(next.kind === "product" ? next.code : next.id) }, { replace: !!target })
  const close = () => {
    setParams({}, { replace: true })
    setResult(null)
  }
  const changeMode = (next: Mode) => {
    setSession(s => ({ ...s, mode: next }))
    setUnknown(null)
    setChoosing(null)
    setFinished(null)
    close()
  }

  const draftOf = (drafts: typeof session.drafts, type: DocumentType): Draft => {
    const draft = drafts[type] ?? newDraft(myStore)
    const keepStore = draft.lines.length > 0 && stores.some(s => s.id === draft.storeId)
    return keepStore ? draft : { ...draft, storeId: myStore }
  }
  const changeDraft = (type: DocumentType, change: (draft: Draft) => Partial<Draft>) =>
    setSession(s => {
      const draft = draftOf(s.drafts, type)
      return { ...s, drafts: { ...s.drafts, [type]: { ...draft, ...change(draft) } } }
    })
  const add = (type: DocumentType, item: Product, chosen?: VariantChoice) => {
    const [only, ...others] = variantChoices(item, type === "entry")
    const choice = chosen ?? (others.length ? undefined : only)
    setChoosing(choice ? null : item)
    if (!choice) return say(true, fill(copy.variant.choose, item))
    const line = { sku: item.sku, variantId: choice.id }
    const before = session.drafts[type]?.lines.find(l => lineKey(l) === lineKey(line))?.quantity ?? 0
    setFinished(null)
    changeDraft(type, d => ({ lines: addUnit(d.lines, line) }))
    return say(true, `${itemLabel({ name: item.name, variant: choice.name })} · ${before + 1}`)
  }

  /** El código desconocido ya es de un artículo: se sigue con lo que se estaba haciendo. */
  const resolve = (item: Product) => {
    setCreating(null)
    setUnknown(null)
    if (mode === "consult") say(true, item.name)
    else add(mode, item)
  }

  const setPicked = (key: string, next: Picked | undefined) => setSession(s => ({ ...s, picks: { ...s.picks, [key]: next ?? {} } }))
  const pick = (key: string, code: string) => {
    // Las variantes de un artículo se tildan juntas: comparten su código.
    const items = pickLines((order ?? doc!).items), found = findProduct(products, code)
    const item = items.find(i => i.sku === found?.sku), name = found?.name ?? code
    if (!item) return say(false, fill(order ? copy.pick.notInOrder : copy.pick.notInDocument, { name }))
    const n = picked[item.sku] ?? 0
    if (n >= item.quantity) return say(false, fill(copy.pick.extra, { name, total: item.quantity }))
    const next = { ...picked, [item.sku]: n + 1 }
    setPicked(key, next)
    const count = fill(copy.pick.of, { n: n + 1, total: item.quantity })
    return say(true, pending(items, next) ? `${name} · ${count}` : copy.pick.complete)
  }

  const onCode = (text: string) => {
    const next = parseCode(text)
    if (next.kind === "product") {
      if (pickKey) return pick(pickKey, next.code)
      const found = findProduct(products, next.code)
      if (mode !== "consult") {
        if (found) return add(mode, found)
        setUnknown(next.code)
        return say(false, copy.unknown.result)
      }
      open(next)
      return found ? say(true, found.name) : say(false, copy.unknown.result)
    }
    open(next)
    setResult(null)
  }

  const onSaved = (type: DocumentType, saved: StockDocument) => {
    setSession(s => {
      const rest = unsaved(type, s.drafts[type]?.lines ?? [], saved.items)
      const drafts = { ...s.drafts, [type]: rest.length ? { ...draftOf(s.drafts, type), requestId: newRequestId(), lines: rest } : undefined }
      // Un traslado recién armado ya está contado: queda listo para despachar.
      const key = documentPickKey(saved)
      return { ...s, drafts, picks: key ? { ...s.picks, [key]: Object.fromEntries(unitsBySku(saved.items).map(i => [i.sku, i.quantity])) } : s.picks }
    })
    say(true, fill(copy.draft.saved, saved))
    if (saved.type === "transfer") return open({ kind: "document", id: saved.id })
    setFinished({ title: fill(copy.draft.saved, saved), action: { label: copy.document.details, to: `/documentos?documento=${saved.id}` } })
  }

  const clear = (type: DocumentType) => {
    const before = session.drafts[type]
    setSession(s => ({ ...s, drafts: { ...s.drafts, [type]: undefined } }))
    setResult(null)
    setFinished({ title: copy.draft.cleared, action: { label: copy.draft.undo, onClick: () => setSession(s => ({ ...s, drafts: { ...s.drafts, [type]: before } })) } })
  }

  if (!stores.length) {
    const t = copy.noStores
    return <EmptyState icon={StoreIcon} title={t.title} description={isAdmin() ? t.admin : t.other} action={isAdmin() ? { label: t.action, to: "/configuracion?seccion=tiendas" } : undefined} />
  }

  const pickProps = {
    storeId: myStore,
    picked,
    onPicked: (next: Picked) => {
      setPicked(pickKey!, next)
      setResult(null)
    },
    onDone: () => setPicked(pickKey!, undefined),
    onClose: close,
    say,
  }

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-3 lg:grid-cols-[24rem_1fr] lg:gap-6">
      <h1 className="sr-only">Escanear</h1>
      {/* Al bajar por la lista, lo de arriba se esconde tras la barra y la cámara queda a la vista. */}
      <div className="sticky -top-15 z-10 -mx-4 -mt-6 flex flex-col gap-2 bg-background/90 px-4 pt-3 pb-2 backdrop-blur-md md:-top-9 md:mx-0 md:mt-0 md:rounded-xl md:p-0 lg:top-18 lg:bg-transparent lg:backdrop-blur-none">
        {lists && <ToggleGroup data-tour="scan-modes" aria-label={copy.modesLabel} value={[target && target.kind !== "product" ? "" : mode]} onValueChange={v => changeMode((v[0] as Mode | undefined) ?? session.mode)} spacing={1} className="grid w-full grid-cols-5">
          {MODES.map(m => {
            const Icon = m === "consult" ? ScanSearch : DOCUMENT_ICONS[m], lines = m === "consult" ? 0 : (session.drafts[m]?.lines.length ?? 0)
            return (
              <ToggleGroupItem key={m} value={m} className="relative h-12 min-w-0 flex-col gap-0.5 px-0 text-xs">
                <Icon className="size-5" />
                {copy.modes[m]}
                {lines > 0 && m !== mode && <span className="absolute top-1 left-1/2 ml-2.5 size-2 rounded-full bg-warning"><span className="sr-only">{fill(copy.inProgress, { n: lines })}</span></span>}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>}
        <ScannerView onCode={onCode} identify={text => identify(products, text)} result={result} paused={!!label || !!creating} autoStart={TOUCH} className="flex-col-reverse" />
        {!TOUCH && <DesktopTools products={products} storeId={myStore} onPick={onCode} />}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {unknown && (
          <UnknownCode
            key={unknown}
            code={unknown}
            say={say}
            onClose={() => setUnknown(null)}
            onCreate={() => setCreating(unknown)}
            onAssigned={resolve}
          />
        )}
        {choosing && mode !== "consult" && (
          <VariantPicker
            product={choosing}
            choices={variantChoices(choosing, mode === "entry")}
            storeId={draftOf(session.drafts, mode).storeId}
            onPick={choice => add(mode, choosing, choice)}
            onClose={() => setChoosing(null)}
          />
        )}
        {product && (
          <ProductView
            product={product}
            storeId={myStore}
            onStore={setMyStore}
            onAction={type => {
              changeMode(type)
              add(type, product)
            }}
            onLabel={() => setLabel(product.sku)}
            onClose={close}
          />
        )}
        {target?.kind === "product" && !product && <UnknownCode key={target.code} code={target.code} say={say} onClose={close} onCreate={() => setCreating(target.code)} onAssigned={resolve} />}
        {order && <OrderView key={order.id} order={order} {...pickProps} />}
        {target?.kind === "order" && !order && <NotFound key={target.id} title={copy.order.notFoundTitle} description={copy.order.notFound} onClose={close} />}
        {doc && <DocumentView key={doc.id} doc={doc} {...pickProps} />}
        {target?.kind === "document" && !doc && <NotFound key={target.id} title={copy.document.notFoundTitle} description={copy.order.notFound} onClose={close} />}
        {!target && mode === "consult" && <EmptyState icon={ScanLine} title={TOUCH ? copy.consult.emptyTitle : copy.desktop.emptyTitle} description={TOUCH ? copy.consult.empty : copy.desktop.empty} />}
        {mode !== "consult" && (
          <DraftView
            key={mode}
            type={mode}
            draft={draftOf(session.drafts, mode)}
            onChange={change => changeDraft(mode, () => change)}
            onStore={id => {
              setMyStore(id)
              changeDraft(mode, () => ({ storeId: id }))
            }}
            onSaved={saved => onSaved(mode, saved)}
            onClear={() => clear(mode)}
            say={say}
            finished={finished}
          />
        )}
      </div>
      <PanelDialog onClose={() => { setLabel(null); setCreating(null) }}>
        {label ? <LabelsPanel products={products} initial={[{ sku: label, quantity: 1 }]} />
        : creating && can("stock", "edit") && <ProductForm barcode={creating} onDone={resolve} onCancel={() => setCreating(null)} />}
      </PanelDialog>
    </div>
  )
}

/** Cualquiera de los códigos de un artículo es el mismo artículo. */
function identify(products: Product[], text: string) {
  const target = parseCode(text)
  return target.kind === "product" ? (findProduct(products, target.code)?.sku ?? target.code) : `${target.kind} ${target.id}`
}
