// Formulario de un pedido: el mismo para cargarlo y para editarlo. El estado no se toca acá: avanza con el
// botón del detalle.
import { useId, useRef, useState, type ReactNode } from "react"
import { Minus, PackagePlus, Plus, Store as StoreIcon, Trash2 } from "lucide-react"
import { getProducts, getSellers, getStores, newRequestId, useData } from "@/api"
import type { DeliveryMethod, Order, OrderItem, PaymentMethod, Product, ProductVariant } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import { Choice, FormField } from "@/components/domain/form-fields"
import { RollingNumber } from "@/components/domain/rolling-number"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import { fill, formatCurrency } from "@/lib/format"
import { NO_SELLER, sellerIdOf } from "@/lib/no-seller"
import { currentUser } from "@/lib/session"
import { FormError } from "@/features/stock/panel-dialog"
import { createOrder, updateOrder, type OrderPatch } from "@/lib/orders"
import { stockOf } from "@/lib/stock"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { coveringStore, isOpen, itemLabel, lineKey, lineTotal, normalizeDni, normalizePhone, sumByKey } from "./order-rules"
import { TOUCH, useSave } from "./order-utils"
import { ProductPicker } from "./product-picker"
import { formatExact, parseAmount, toText } from "@/features/payments/payments"
import { SlotField } from "./slot-field"
import { ProductPhoto } from "@/features/catalog/product-photo"

const t = copy.form
const AUTO = "auto"
const NO_VARIANT = "none"
/** Un renglón en edición: `id` lo distingue de otro con el mismo artículo; no se manda al guardar. */
type Row = OrderItem & { id: string }
let rowSeq = 0
const toRow = (item: OrderItem): Row => ({ ...item, id: `r${++rowSeq}` })
const fromRows = (rows: Row[]): OrderItem[] => rows.map(row => {
  const { id, ...item } = row
  void id
  return item
})
const options = <K extends string>(map: Record<K, string>) => (Object.entries(map) as [K, string][]).map(([value, label]) => ({ value, label }))


export function OrderForm({ order: current, onSaved, onBack }: {
  /** Sin pedido, es uno nuevo. */
  order?: Order
  onSaved: (order: Order) => void
  onBack: () => void
}) {
  const sellers = useData(getSellers).filter(s => s.active || s.id === current?.sellerId)
  const stores = useData(getStores)
  const products = useData(getProducts)
  // Se compara contra lo que había al abrir: si otro cambia el pedido mientras tanto, no se pisa lo suyo.
  const [order] = useState(current)
  const [requestId] = useState(newRequestId)
  /** Lo que ya se mandó al crear: si se cortó la señal, el servidor pudo guardar una versión anterior. */
  const sent = useRef<string[]>([])
  const { saving, error: failure, save } = useSave()
  const root = useRef<HTMLDivElement>(null)

  const [draft, setDraft] = useState({
    sellerId: order ? sellerIdOf(order) : sellers.length === 1 ? sellers[0].id : sellers.length ? "" : NO_SELLER,
    storeId: order?.storeId ?? AUTO,
    customerName: order?.customerName ?? "",
    customerPhone: order?.customerPhone ?? "",
    customerDni: order?.customerDni ?? "",
    customerEmail: order?.customerEmail ?? "",
    customerAddress: order?.customerAddress ?? "",
    deliveryMethod: order?.deliveryMethod ?? ("delivery" as DeliveryMethod),
    deliveryDate: order?.deliveryDate ?? "",
    deliverySlot: order?.deliverySlot ?? "",
    paymentMethod: order?.paymentMethod ?? ("bank_transfer" as PaymentMethod),
    notes: order?.notes ?? "",
    deliveryNote: order?.deliveryNote ?? "",
    shippingCost: order?.shippingCost ? toText(order.shippingCost) : "",
    shippingFree: order?.shippingFree ?? false,
  })
  const [items, setItems] = useState<Row[]>(() => (order?.items ?? []).map(toRow))
  const [tried, setTried] = useState(false)
  // Preferencia de cada uno (Configuración, Cuenta): repetir un artículo suma cantidad o abre otro renglón.
  const [separate] = useState(() => !!currentUser()?.separateLines)
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft(d => ({ ...d, [key]: value }))
  const setItem = (id: string, patch: Partial<OrderItem>) => setItems(list => list.map(i => (i.id === id ? { ...i, ...patch } : i)))
  /** El mismo artículo y variante, cobrado o bonificado igual: ahí se suma cantidad, salvo que prefiera renglones aparte. */
  const twin = (list: Row[], line: Row) => (separate ? undefined : list.find(i => i.id !== line.id && lineKey(i) === lineKey(line) && i.bonus === line.bonus))
  /** Cambia la variante de un renglón, con su precio de lista; si ya había otro igual, se juntan. */
  const setVariant = (id: string, variant: ProductVariant | undefined) =>
    setItems(list => {
      const line = list.find(i => i.id === id)!
      const product = products.find(p => p.sku === line.sku)
      const price = variant?.price ?? product?.price ?? line.price
      const next = { ...line, variantId: variant?.id ?? null, variant: variant?.name ?? "", price }
      const same = twin(list, next)
      if (!same) return list.map(i => (i === line ? next : i))
      return list.flatMap(i => (i === line ? [] : i === same ? [{ ...i, quantity: i.quantity + line.quantity }] : [i]))
    })

  const activeStores = stores.filter(s => s.active).map(s => s.id)
  if (!order && (!activeStores.length || !products.length)) {
    const s = t.setup
    return activeStores.length
      ? <EmptyState icon={PackagePlus} title={s.productTitle} description={s.productDescription} action={{ label: s.productAction, to: "/stock?nuevo=1" }} />
      : <EmptyState icon={StoreIcon} title={s.storeTitle} description={s.storeDescription} action={{ label: s.storeAction, to: "/configuracion?seccion=tiendas" }} />
  }

  const stockLocked = !!order && (order.stockOut || !isOpen(order))
  /** Las tiendas de donde puede salir: las del vendedor; sin vendedor, cualquiera. */
  const storesOf = (id: string) => (id === NO_SELLER ? activeStores : (sellers.find(s => s.id === id)?.storeIds ?? []))
  // Quien no los ve no puede cargarlos: no lo encontraría después.
  const me = currentUser()
  const canLeaveOut = me?.role === "admin" || !me?.sellerId || me.seesUnassigned || order?.sellerId === null
  const storeName = (id: string) => stores.find(s => s.id === id)?.name ?? id
  const storeIds = storesOf(draft.sellerId).filter(id => id === order?.storeId || stores.find(s => s.id === id)?.active)
  if (order && draft.sellerId === sellerIdOf(order) && !storeIds.includes(order.storeId)) storeIds.push(order.storeId)

  /** Lo que este pedido puede tomar de una tienda: lo disponible más lo que él mismo ya tiene reservado ahí. */
  const available = (item: Pick<OrderItem, "sku" | "variantId">, storeId: string) => {
    const product = products.find(p => p.sku === item.sku)
    const own = (order?.storeId === storeId && order.items.find(i => lineKey(i) === lineKey(item))?.quantity) || 0
    return product ? Math.max(0, stockOf(product, storeId, item.variantId).available + own) : 0
  }
  // Automática: la misma regla que aplica el servidor al guardar.
  // El stock va por artículo y variante: dos renglones del mismo (uno bonificado) piden la suma.
  const needed = sumByKey(items)
  const neededOf = (item: OrderItem) => needed.find(i => lineKey(i) === lineKey(item))?.quantity ?? item.quantity
  const storeId = draft.storeId !== AUTO ? draft.storeId : (coveringStore(storeIds, needed, available) ?? storeIds[0] ?? "")
  const missing = storeId && !stockLocked ? needed.reduce((n, i) => n + Math.max(0, i.quantity - available(i, storeId)), 0) : 0
  /** Artículo con variantes sin decir cuál. Vale si queda stock sin repartir, o si el pedido ya vino así. */
  const needsVariant = (item: OrderItem) =>
    item.variantId === null &&
    !!products.find(p => p.sku === item.sku)?.variants.some(v => v.active) &&
    !order?.items.some(i => lineKey(i) === lineKey(item)) &&
    !(storeId && available(item, storeId) > 0)
  // Como los demás importes: "2.500" son dos mil quinientos.
  const typedShipping = draft.deliveryMethod === "delivery" && !draft.shippingFree && draft.shippingCost.trim() ? parseAmount(draft.shippingCost) : 0
  const shipping = typedShipping >= 0 ? Math.round(typedShipping * 100) / 100 : 0
  // El envío es un renglón más del total, y el ajuste de Pedix se conserva al editar.
  const adjustment = order?.adjustment ?? 0
  const total = items.reduce((n, i) => n + lineTotal(i), 0) + shipping + adjustment

  /** Devuelve cuántas unidades de ese artículo quedan en el pedido. */
  const add = (p: Product, v?: ProductVariant) => {
    const line = toRow({ sku: p.sku, variantId: v?.id ?? null, name: p.name, variant: v?.name ?? "", price: v?.price ?? p.price ?? 0, quantity: 1, bonus: false })
    // El último agregado va arriba: se ve sin desplazarse.
    setItems(list => {
      const same = twin(list, line)
      return same ? list.map(i => (i === same ? { ...i, quantity: i.quantity + 1 } : i)) : [line, ...list]
    })
    return items.filter(i => lineKey(i) === lineKey(line)).reduce((n, i) => n + i.quantity, 0) + 1
  }

  /** Al cambiar de vendedor, uno nuevo vuelve a la tienda automática; uno guardado conserva la suya si el otro la usa. */
  const chooseSeller = (id: string) => {
    const open = storesOf(id).filter(x => stores.find(s => s.id === x)?.active)
    const store = !order ? AUTO
      : stockLocked || id === sellerIdOf(order) ? order.storeId
      : open.includes(draft.storeId) ? draft.storeId
      : (coveringStore(open, needed, available) ?? open[0] ?? draft.storeId)
    setDraft(d => ({ ...d, sellerId: id, storeId: store }))
  }

  const delivery = draft.deliveryMethod === "delivery"
  // El retiro en el local puede no tener teléfono, y uno que ya estaba no se vuelve a exigir.
  const typed = draft.customerPhone.trim()
  const phone = typed === order?.customerPhone || (!typed && !delivery) ? typed : normalizePhone(typed)
  const dni = normalizeDni(draft.customerDni)
  const email = draft.customerEmail.trim()
  const invalid: Partial<Record<keyof typeof t.errors, boolean>> = {
    seller: !draft.sellerId,
    items: !items.length || items.some(i => !i.quantity),
    variant: items.some(needsVariant),
    name: !draft.customerName.trim(),
    phone: phone === null,
    dni: dni === null,
    email: !!email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email),
    address: delivery && !draft.customerAddress.trim(),
    shipping: !(typedShipping >= 0),
  }
  // Recién después de intentar guardar, y cada error se va al corregirlo.
  const error = (key: keyof typeof t.errors) => (tried && invalid[key] ? t.errors[key] : undefined)

  const submit = async () => {
    setTried(true)
    if (phone === null || Object.values(invalid).some(Boolean)) {
      requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus())
      return
    }

    const next = {
      customerName: draft.customerName.trim(),
      customerPhone: phone,
      customerDni: dni || null,
      customerEmail: email || null,
      customerAddress: delivery ? draft.customerAddress.trim() : null,
      deliveryMethod: draft.deliveryMethod,
      deliveryDate: draft.deliveryDate || null,
      deliverySlot: draft.deliverySlot.trim() || null,
      paymentMethod: draft.paymentMethod,
      notes: draft.notes.trim() || null,
      deliveryNote: draft.deliveryNote.trim() || null,
      shippingCost: shipping,
      shippingFree: delivery && draft.shippingFree,
      items: fromRows(items),
    }
    const sellerId = draft.sellerId === NO_SELLER ? null : draft.sellerId
    if (!order) {
      const input = { ...next, sellerId, storeId: draft.storeId === AUTO ? undefined : draft.storeId }
      const body = JSON.stringify(input)
      const changedSince = sent.current.some(b => b !== body)
      sent.current.push(body)
      const created = await save(async () => {
        const saved = await createOrder({ ...input, requestId })
        // El reintento devuelve el pedido tal como entró la primera vez: se le pasan las correcciones.
        return changedSince ? updateOrder(saved.id, { ...input, items: input.items.map(i => ({ ...i, details: i.details ?? null })) }) : saved
      })
      if (!created) return
      toast.success(fill(t.created, { number: created.number }))
      return onSaved(created)
    }
    // Solo lo que cambió.
    const changed = Object.fromEntries(
      Object.entries({ ...next, sellerId, storeId: draft.storeId }).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(order[k as keyof Order])),
    ) as OrderPatch
    if (!Object.keys(changed).length) {
      toast(t.noChanges)
      return onBack()
    }
    const updated = await save(() => updateOrder(order.id, changed.items ? { ...changed, itemsBefore: order.items } : changed))
    if (!updated) return
    toast.success(t.saved, { description: updated.number })
    onSaved(updated)
  }

  const err = (key: keyof typeof t.errors) => (error(key) ? { "aria-invalid": true, "aria-describedby": `f-${key}-help` } : {})

  const sellerField = (
    <FormField label={t.seller} id="f-seller" error={error("seller")} hint={draft.sellerId === NO_SELLER ? t.noSellerHint : undefined}>
      <Choice className="h-9 w-full min-w-0"
        id="f-seller"
        value={draft.sellerId}
        onChange={chooseSeller}
        options={[...sellers.map(s => ({ value: s.id, label: s.name })), ...(canLeaveOut ? [{ value: NO_SELLER, label: labels.noSeller }] : [])]}
        placeholder={t.sellerPlaceholder}
        invalid={!!error("seller")}
      />
    </FormField>
  )

  /** Quién vende y de dónde sale. En uno nuevo va primero, porque define lo disponible; al editar, al final. */
  const origin = (
    <div className={cn("grid gap-4 sm:grid-cols-2")}>
      {sellerField}
      {!stockLocked && storeIds.length > 0 && (
        <FormField label={t.store} id="f-store">
          <Choice className="h-9 w-full min-w-0"
            id="f-store"
            value={draft.storeId}
            onChange={v => set("storeId", v)}
            options={[
              ...(order ? [] : [{ value: AUTO, label: items.length ? fill(t.autoChosen, { store: storeName(storeId) }) : t.auto }]),
              ...storeIds.map(id => ({ value: id, label: storeName(id) })),
            ]}
          />
        </FormField>
      )}
    </div>
  )
  const bar = (
    <div
      data-tour="total"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5",
        // Fija arriba, debajo de la barra de la app, con el total a la vista al cambiar artículos.
        "sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-10 mb-4 rounded-xl bg-surface-2 shadow-raised ring-1 ring-foreground/10 md:top-18",
      )}
    >
      <p role="status" className="w-full text-[0.8125rem] font-medium text-warning-ink empty:hidden">
        {missing > 0 && fill(t.missing[missing === 1 ? 0 : 1], { count: missing, store: storeName(storeId) })}
      </p>
      {failure && <div className="w-full"><FormError>{failure}</FormError></div>}
      <span className="mr-auto flex flex-col">
        <span className="text-xs text-muted-foreground">{t.total}</span>
        {/* Los dígitos ruedan al cambiar; con movimiento reducido, cambia de una. */}
        <RollingNumber value={total} format="currency" className="text-base font-semibold" />
        {adjustment !== 0 && <span className="text-xs text-muted-foreground tabular-nums">{adjustment < 0 ? copy.detail.discounts : copy.detail.surcharges}: {formatCurrency(adjustment)}</span>}
      </span>
      <Button variant="primary" className="px-4" disabled={saving} onClick={submit}>
        {saving ? t.saving : order ? t.save : t.create}
      </Button>
    </div>
  )

  const sale = <FormSection tour="sale" title={t.sections.sale.title} description={t.sections.sale.description}>{origin}</FormSection>

  return (
    // Sin <form>: el lector trae el suyo, y el Enter de una pistola de códigos no tiene que guardar el pedido.
    <div ref={root} className={cn("flex min-h-0 flex-1 flex-col text-sm", TOUCH)}>
      {bar}
      {/* Una sección debajo de otra; scroll-mt: lo que recibe el foco no queda debajo de la barra. */}
      <div className="[&_input]:scroll-mt-40 flex flex-col rounded-xl bg-panel px-4 shadow-card ring-1 ring-foreground/10 sm:px-6">
        {!order && sale}

        <FormSection tour="products" title={t.sections.products.title} description={stockLocked ? undefined : t.sections.products.description}>
          {stockLocked ? (
            <p className="rounded-lg bg-muted px-3 py-2.5 text-[0.8125rem] text-muted-foreground">{t.locked}</p>
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <ProductPicker products={products.filter(p => p.active)} available={(p, v) => (!storeId ? null : v || !p.variants.length ? available({ sku: p.sku, variantId: v?.id ?? null }, storeId) : Math.max(0, stockOf(p, storeId).available))} onAdd={add} invalid={!!error("items")} />
              {(error("items") || error("variant")) && <p id="f-items-help" className="text-xs text-delete-ink">{error("items") || error("variant")}</p>}
              {items.length > 0 && (
                <div className="rounded-lg ring-1 ring-foreground/10">
              <ul className="flex flex-col divide-y">
                {items.map(item => {
                  const key = item.id
                  const pickVariant = needsVariant(item)
                  const n = storeId && !pickVariant ? available(item, storeId) : null
                  const short = n !== null && n < neededOf(item)
                  // Las activas, más la que ya tiene aunque se haya desactivado.
                  const product = products.find(p => p.sku === item.sku)
                  const variants = product?.variants.filter(v => v.active || v.id === item.variantId) ?? []
                  return (
                    // En el teléfono: foto, nombre y quitar arriba; cantidad y precio abajo, a todo el ancho.
                    <li key={key} className="flex items-start gap-2 py-3 pr-1.5 pl-3 max-sm:flex-wrap max-sm:gap-y-3">
                      <ProductPhoto id={product?.photos[0]} className="mt-0.5 h-9 w-12 shrink-0 rounded-md" />
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 max-sm:contents">
                        <span className="min-w-0 flex-[1_1_14rem] max-sm:basis-0">
                          <span className="block wrap-anywhere text-pretty">{item.name}</span>
                          {variants.length > 0 ? (
                            <Choice
                              className="my-1 h-9 w-full min-w-0 sm:w-auto sm:max-w-64"
                              label={fill(t.variant, { name: item.name })}
                              value={pickVariant ? "" : item.variantId === null ? NO_VARIANT : String(item.variantId)}
                              placeholder={t.pickVariant}
                              id={`f-variant-${key}`}
                              invalid={tried && pickVariant}
                              onChange={v => setVariant(key, variants.find(x => String(x.id) === v))}
                              options={[...(item.variantId === null && !pickVariant ? [{ value: NO_VARIANT, label: t.noVariant }] : []), ...variants.map(v => ({ value: String(v.id), label: v.name }))]}
                            />
                          ) : item.variant && <span className="block text-[0.8125rem] text-muted-foreground">{item.variant}</span>}
                          {item.details && <span className="block text-[0.8125rem] text-pretty">{item.details}</span>}
                          <span className="text-xs text-muted-foreground">
                            <span className="font-mono">{item.sku}</span>
                            {n !== null && <span className={cn(short && "font-medium text-warning-ink")}> · {fill(short ? t.short : t.available, { count: n })}</span>}
                          </span>
                        {/* El precio es el de lista y no se toca: lo que no se cobra se bonifica. */}
                        <label className="mt-1 flex w-fit min-h-11 cursor-pointer items-center gap-2 text-[0.8125rem] md:min-h-8">
                          <Checkbox
                            checked={item.bonus}
                            aria-label={`${t.bonus}: ${itemLabel(item)}`}
                            onCheckedChange={bonus => setItems(list => {
                              const next = { ...item, bonus }
                              const same = twin(list, next)
                              if (!same) return list.map(i => (i.id === key ? next : i))
                              return list.flatMap(i => (i.id === key ? [] : i === same ? [{ ...i, quantity: i.quantity + item.quantity }] : [i]))
                            })}
                          />
                          {t.bonus}
                        </label>
                        </span>
                        <span className="flex items-center gap-3 max-sm:order-1 max-sm:basis-full sm:contents">
                        <span className="inline-flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="icon-lg"
                            aria-label={fill(t.less, { name: itemLabel(item) })}
                            disabled={item.quantity <= 1}
                            onClick={() => setItem(key, { quantity: item.quantity - 1 })}
                          >
                            <Minus />
                          </Button>
                          <Input
                            inputMode="numeric"
                            aria-label={`${t.quantity}: ${itemLabel(item)}`}
                            className="h-9 w-12 text-center tabular-nums"
                            value={item.quantity || ""}
                            onFocus={e => e.currentTarget.select()}
                            onChange={e => setItem(key, { quantity: Number(e.target.value.replace(/\D/g, "").slice(0, 4)) })}
                          />
                          <Button variant="outline" size="icon-lg" aria-label={fill(t.more, { name: itemLabel(item) })} onClick={() => setItem(key, { quantity: item.quantity + 1 })}>
                            <Plus />
                          </Button>
                        </span>
                        <span className="ml-auto flex flex-col items-end text-right tabular-nums">
                          <span className={cn("font-medium", item.bonus && "text-muted-foreground line-through")}>{formatCurrency(item.price * item.quantity)}</span>
                          {item.quantity > 1 && <span className="text-xs text-muted-foreground">{fill(t.each, { price: formatCurrency(item.price) })}</span>}
                        </span>
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="mt-1 text-muted-foreground/60 hover:text-delete-ink max-md:mt-0"
                        aria-label={fill(t.remove, { name: itemLabel(item) })}
                        onClick={() => setItems(list => list.filter(i => i.id !== key))}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  )
                })}
              </ul>
                </div>
              )}
              {items.length > 0 && <ClearItems count={items.length} onClear={() => setItems([])} />}
            </div>
          )}
        </FormSection>

        <FormSection tour="customer" title={t.sections.customer.title} description={t.sections.customer.description}>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t.name} id="f-name" error={error("name")} className="sm:col-span-2">
              <Input id="f-name" className="h-9" maxLength={120} value={draft.customerName} onChange={e => set("customerName", e.target.value)} autoComplete="off" autoCapitalize="words" {...err("name")} />
            </FormField>
            <FormField label={t.phone} id="f-phone" error={error("phone")}>
              <Input id="f-phone" type="tel" className="h-9" maxLength={40} value={draft.customerPhone} onChange={e => set("customerPhone", e.target.value)} autoComplete="off" {...err("phone")} />
            </FormField>
            <FormField label={t.dni} id="f-dni" error={error("dni")}>
              <Input id="f-dni" inputMode="numeric" className="h-9" maxLength={15} value={draft.customerDni} onChange={e => set("customerDni", e.target.value)} autoComplete="off" {...err("dni")} />
            </FormField>
            <FormField label={t.email} id="f-email" error={error("email")} className="sm:col-span-2">
              <Input id="f-email" type="email" className="h-9" maxLength={254} value={draft.customerEmail} onChange={e => set("customerEmail", e.target.value)} autoComplete="off" {...err("email")} />
            </FormField>
          </div>
        </FormSection>

        <FormSection tour="delivery" title={t.sections.delivery.title} description={t.sections.delivery.description}>
          <div className="grid gap-4 sm:grid-cols-2">
            <ToggleGroup
              variant="outline"
              spacing={0}
              className="w-full sm:col-span-2"
              value={[draft.deliveryMethod]}
              onValueChange={v => { if (v[0]) set("deliveryMethod", v[0] as DeliveryMethod) }}
              aria-label={t.method}
            >
              {options(labels.deliveryMethod).map(o => <ToggleGroupItem key={o.value} value={o.value} className="h-9 flex-1">{o.label}</ToggleGroupItem>)}
            </ToggleGroup>
            {draft.deliveryMethod === "delivery" && (
              <FormField label={t.address} id="f-address" error={error("address")} className="sm:col-span-2">
                <Input id="f-address" className="h-9" maxLength={300} value={draft.customerAddress} onChange={e => set("customerAddress", e.target.value)} autoComplete="off" {...err("address")} />
              </FormField>
            )}
            {draft.deliveryMethod === "delivery" && (
              <FormField label={t.shipping} id="f-shipping" error={error("shipping")} hint={draft.shippingFree ? t.shippingFreeHint : shipping ? `${formatExact(shipping)}. ${t.shippingHint}` : t.shippingHint} className="sm:col-span-2">
                <div className="flex items-center gap-4">
                  <span className="relative block min-w-0 flex-1 sm:w-48 sm:flex-none">
                    <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true">$</span>
                    <Input
                      id="f-shipping"
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={20}
                      disabled={draft.shippingFree}
                      className="h-9 pl-6 text-right tabular-nums"
                      value={draft.shippingFree ? "" : draft.shippingCost}
                      onChange={e => set("shippingCost", e.target.value)}
                      {...err("shipping")}
                    />
                  </span>
                  {/* Bonificado: el envío no se cobra y así figura en el pedido. */}
                  <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 md:min-h-8">
                    <Checkbox checked={draft.shippingFree} onCheckedChange={v => set("shippingFree", v)} />
                    {t.shippingFree}
                  </label>
                </div>
              </FormField>
            )}
            <FormField label={t.date} id="f-date">
              <Input id="f-date" type="date" className="h-9" value={draft.deliveryDate} onChange={e => set("deliveryDate", e.target.value)} />
            </FormField>
            <FormField label={t.slot} id="f-slot">
              <SlotField id="f-slot" value={draft.deliverySlot} onChange={v => set("deliverySlot", v)} />
            </FormField>
            <FormField label={t.deliveryNote} id="f-delivery-note" hint={t.deliveryNoteHint} className="sm:col-span-2">
              <Textarea id="f-delivery-note" className="min-h-16" maxLength={1000} value={draft.deliveryNote} onChange={e => set("deliveryNote", e.target.value)} />
            </FormField>
            <FormField label={t.payment} id="f-payment" className="sm:col-span-2">
              <Choice<PaymentMethod> className="h-9 w-full min-w-0" id="f-payment" value={draft.paymentMethod} onChange={v => set("paymentMethod", v)} options={options(labels.paymentMethod)} />
            </FormField>
          </div>
        </FormSection>

        {order && sale}

        <FormSection title={t.sections.notes.title} description={t.sections.notes.description}>
          <Textarea id="f-notes" aria-label={t.notes} maxLength={500} value={draft.notes} onChange={e => set("notes", e.target.value)} />
        </FormSection>
      </div>
    </div>
  )
}

/** Un bloque del formulario: título y bajada a la izquierda en pantalla ancha, arriba en el teléfono; una línea lo separa del anterior. */
function FormSection({ tour, title, description, children }: { tour?: string; title: string; description?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section data-tour={tour} aria-labelledby={id} className="grid min-w-0 gap-4 border-t py-6 first:border-t-0 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-10">
      <div>
        <h2 id={id} className="text-base font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-[0.8125rem] text-muted-foreground text-pretty">{description}</p>}
      </div>
      <div className="min-w-0 max-w-3xl">{children}</div>
    </section>
  )
}

/** Vaciar la lista, con la confirmación en el mismo lugar para no apilar diálogos. */
function ClearItems({ count, onClear }: { count: number; onClear: () => void }) {
  const [asking, setAsking] = useState(false)
  const c = t.clear
  if (!asking) {
    return <Button variant="ghost" size="sm" className="self-end text-muted-foreground hover:text-delete-ink" onClick={() => setAsking(true)}><Trash2 />{c.label}</Button>
  }
  return (
    <div role="alertdialog" aria-label={c.label} aria-describedby="clear-text" className="flex flex-wrap items-center justify-end gap-2">
      <p id="clear-text" className="mr-auto text-[0.8125rem]">{fill(c.question[count === 1 ? 0 : 1], { count })}</p>
      <Button autoFocus variant="neutral" size="sm" onClick={() => setAsking(false)}>{c.keep}</Button>
      <Button variant="delete" size="sm" onClick={onClear}><Trash2 />{c.confirm}</Button>
    </div>
  )
}
