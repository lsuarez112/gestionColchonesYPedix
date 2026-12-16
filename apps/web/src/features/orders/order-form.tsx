// Formulario de un pedido: el mismo para cargarlo y para editarlo. El estado no se toca acá: avanza con el
// botón del detalle.
import { useRef, useState, type ReactNode } from "react"
import { Minus, PackagePlus, Plus, Trash2, UserPlus } from "lucide-react"
import { getProducts, getSellers, getStores, newRequestId, useData } from "@/api"
import type { DeliveryMethod, Order, OrderItem, PaymentMethod, Product } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import { Choice, FormField } from "@/components/domain/form-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import { fill, formatCurrency } from "@/lib/format"
import { FormError } from "@/features/stock/panel-dialog"
import { createOrder, updateOrder, type OrderPatch } from "@/lib/orders"
import { stockOf } from "@/lib/stock"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { coveringStore, isOpen, normalizePhone } from "./order-rules"
import { TOUCH, useSave } from "./order-utils"
import { ProductPicker } from "./product-picker"

const t = copy.form
const NO_SLOT = t.slots[0]
const AUTO = "auto"
const options = <K extends string>(map: Record<K, string>) => (Object.entries(map) as [K, string][]).map(([value, label]) => ({ value, label }))

const Legend = ({ children }: { children: ReactNode }) => (
  <legend className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</legend>
)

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
  const { saving, error: failure, save } = useSave()
  const root = useRef<HTMLDivElement>(null)

  const [draft, setDraft] = useState({
    sellerId: order?.sellerId ?? (sellers.length === 1 ? sellers[0].id : ""),
    storeId: order?.storeId ?? AUTO,
    customerName: order?.customerName ?? "",
    customerPhone: order?.customerPhone ?? "",
    customerAddress: order?.customerAddress ?? "",
    deliveryMethod: order?.deliveryMethod ?? ("delivery" as DeliveryMethod),
    deliveryDate: order?.deliveryDate ?? "",
    deliverySlot: order?.deliverySlot ?? NO_SLOT,
    paymentMethod: order?.paymentMethod ?? ("bank_transfer" as PaymentMethod),
    notes: order?.notes ?? "",
  })
  const [items, setItems] = useState<OrderItem[]>(order?.items ?? [])
  const [tried, setTried] = useState(false)
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft(d => ({ ...d, [key]: value }))
  const setItem = (sku: string, patch: Partial<OrderItem>) => setItems(list => list.map(i => (i.sku === sku ? { ...i, ...patch } : i)))

  if (!order && (!sellers.length || !products.length)) {
    const s = t.setup
    return sellers.length
      ? <EmptyState icon={PackagePlus} title={s.productTitle} description={s.productDescription} action={{ label: s.productAction, to: "/stock?nuevo=1" }} />
      : <EmptyState icon={UserPlus} title={s.sellerTitle} description={s.sellerDescription} action={{ label: s.sellerAction, to: "/configuracion" }} />
  }

  /** Editar es una página y cargar uno nuevo, un diálogo: cambia quién hace scroll. */
  const page = !!order
  const stockLocked = !!order && (order.stockOut || !isOpen(order))
  const seller = sellers.find(s => s.id === draft.sellerId)
  const storeName = (id: string) => stores.find(s => s.id === id)?.name ?? id
  const storeIds = (seller?.storeIds ?? []).filter(id => id === order?.storeId || stores.find(s => s.id === id)?.active)
  if (order && !storeIds.includes(order.storeId)) storeIds.push(order.storeId)

  /** Lo que este pedido puede tomar de una tienda: lo disponible más lo que él mismo ya tiene reservado ahí. */
  const available = (sku: string, storeId: string) => {
    const product = products.find(p => p.sku === sku)
    const own = order?.storeId === storeId ? (order.items.find(i => i.sku === sku)?.quantity ?? 0) : 0
    return product ? Math.max(0, stockOf(product, storeId).available + own) : 0
  }
  // Automática: la misma regla que aplica el servidor al guardar.
  const storeId = draft.storeId !== AUTO ? draft.storeId : (coveringStore(storeIds, items, available) ?? storeIds[0] ?? "")
  const missing = storeId && !stockLocked ? items.reduce((n, i) => n + Math.max(0, i.quantity - available(i.sku, storeId)), 0) : 0
  const total = items.reduce((n, i) => n + i.price * i.quantity, 0)

  const add = (p: Product) => {
    // El último agregado va arriba: se ve sin desplazarse.
    setItems(list => (list.some(i => i.sku === p.sku)
      ? list.map(i => (i.sku === p.sku ? { ...i, quantity: i.quantity + 1 } : i))
      : [{ sku: p.sku, name: p.name, price: p.price ?? 0, quantity: 1 }, ...list]))
    return (items.find(i => i.sku === p.sku)?.quantity ?? 0) + 1
  }

  const delivery = draft.deliveryMethod === "delivery"
  // El retiro en el local puede no tener teléfono, y uno que ya estaba no se vuelve a exigir.
  const typed = draft.customerPhone.trim()
  const phone = typed === order?.customerPhone || (!typed && !delivery) ? typed : normalizePhone(typed)
  const invalid: Partial<Record<keyof typeof t.errors, boolean>> = {
    seller: !order && !seller,
    items: !items.length || items.some(i => !i.quantity),
    name: !draft.customerName.trim(),
    phone: phone === null,
    address: delivery && !draft.customerAddress.trim(),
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
      customerAddress: delivery ? draft.customerAddress.trim() : null,
      deliveryMethod: draft.deliveryMethod,
      deliveryDate: draft.deliveryDate || null,
      deliverySlot: draft.deliverySlot === NO_SLOT ? null : draft.deliverySlot,
      paymentMethod: draft.paymentMethod,
      notes: draft.notes.trim() || null,
      items,
    }
    if (!order) {
      const created = await save(() => createOrder({ ...next, requestId, sellerId: draft.sellerId, storeId: draft.storeId === AUTO ? undefined : draft.storeId }))
      if (!created) return
      toast.success(fill(t.created, { number: created.number }))
      return onSaved(created)
    }
    // Solo lo que cambió.
    const changed = Object.fromEntries(
      Object.entries({ ...next, storeId: draft.storeId }).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(order[k as keyof Order])),
    ) as OrderPatch
    if (!Object.keys(changed).length) {
      toast(t.noChanges)
      return onBack()
    }
    const updated = await save(() => updateOrder(order.id, changed))
    if (!updated) return
    toast.success(t.saved, { description: updated.number })
    onSaved(updated)
  }

  const err = (key: keyof typeof t.errors) => (error(key) ? { "aria-invalid": true, "aria-describedby": `f-${key}-help` } : {})

  return (
    // Sin <form>: el lector trae el suyo, y el Enter de una pistola de códigos no tiene que guardar el pedido.
    <div ref={root} className={cn("flex min-h-0 flex-1 flex-col text-sm", TOUCH)}>
      <div
        className={cn(
          page
            ? "grid gap-6 rounded-xl bg-panel p-4 shadow-card ring-1 ring-foreground/10 sm:p-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-x-8"
            : "flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5",
        )}
      >
        {stockLocked ? (
          <p className="rounded-lg bg-muted px-3 py-2.5 text-[0.8125rem] text-muted-foreground lg:col-span-2">{t.locked}</p>
        ) : (
          <div className="flex min-w-0 flex-col gap-6">
            <div className="grid gap-4 sm:grid-cols-2">
              {!order && (
                <FormField label={t.seller} id="f-seller" error={error("seller")}>
                  <Choice className="h-9 w-full min-w-0"
                    id="f-seller"
                    value={draft.sellerId}
                    onChange={id => setDraft(d => ({ ...d, sellerId: id, storeId: AUTO }))}
                    options={sellers.map(s => ({ value: s.id, label: s.name }))}
                    placeholder={t.sellerPlaceholder}
                    invalid={!!error("seller")}
                  />
                </FormField>
              )}
              {storeIds.length > 0 && (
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

            <fieldset className="flex min-w-0 flex-col gap-3">
              <Legend>{t.products}</Legend>
              <ProductPicker products={products.filter(p => p.active)} available={sku => (storeId ? available(sku, storeId) : null)} onAdd={add} invalid={!!error("items")} />
              {error("items") && <p id="f-items-help" className="text-xs text-delete-ink">{t.errors.items}</p>}
              {items.length > 0 && (
                // En la página ancha hace scroll solo la lista: la observación queda cerca con muchos artículos.
                <ScrollArea className="rounded-lg ring-1 ring-foreground/10" viewportClassName={cn(page && "lg:max-h-[max(20rem,50dvh)]")}>
                  <ul className="flex flex-col divide-y">
                    {items.map(item => {
                      const n = storeId ? available(item.sku, storeId) : null
                      const short = n !== null && n < item.quantity
                      return (
                        <li key={item.sku} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
                          <span className="min-w-0 flex-[1_1_14rem]">
                            <span className="block wrap-anywhere text-pretty">{item.name}</span>
                            <span className="text-xs text-muted-foreground">
                              <span className="font-mono">{item.sku}</span>
                              {n !== null && <span className={cn(short && "font-medium text-warning-ink")}> · {fill(short ? t.short : t.available, { count: n })}</span>}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Button
                              variant="outline"
                              size="icon-lg"
                              aria-label={fill(item.quantity > 1 ? t.less : t.remove, { name: item.name })}
                              onClick={() => (item.quantity > 1 ? setItem(item.sku, { quantity: item.quantity - 1 }) : setItems(list => list.filter(i => i.sku !== item.sku)))}
                            >
                              {item.quantity > 1 ? <Minus /> : <Trash2 className="text-delete-ink" />}
                            </Button>
                            <Input
                              inputMode="numeric"
                              aria-label={`${t.quantity}: ${item.name}`}
                              className="h-9 w-12 text-center tabular-nums"
                              value={item.quantity || ""}
                              onFocus={e => e.currentTarget.select()}
                              onChange={e => setItem(item.sku, { quantity: Number(e.target.value.replace(/\D/g, "").slice(0, 4)) })}
                            />
                            <Button variant="outline" size="icon-lg" aria-label={fill(t.more, { name: item.name })} onClick={() => setItem(item.sku, { quantity: item.quantity + 1 })}>
                              <Plus />
                            </Button>
                          </span>
                          <span className="relative ml-auto w-32">
                            <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true">$</span>
                            <Input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              aria-label={`${t.price}: ${item.name}`}
                              className="h-9 pl-6 text-right tabular-nums [&::-webkit-inner-spin-button]:appearance-none"
                              value={item.price || ""}
                              onFocus={e => e.currentTarget.select()}
                              onChange={e => setItem(item.sku, { price: Math.max(0, Number(e.target.value)) })}
                            />
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </ScrollArea>
              )}
            </fieldset>
          </div>
        )}

        {/* Con la mercadería ya afuera no hay columna de artículos: cliente y entrega van lado a lado. */}
        <div className={cn("flex min-w-0 flex-col gap-6", stockLocked && "lg:col-span-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8")}>
          <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Legend>{t.customer}</Legend>
            <FormField label={t.name} id="f-name" error={error("name")}>
              <Input id="f-name" className="h-9" maxLength={120} value={draft.customerName} onChange={e => set("customerName", e.target.value)} autoComplete="off" autoCapitalize="words" {...err("name")} />
            </FormField>
            <FormField label={t.phone} id="f-phone" error={error("phone")} hint={t.phoneHint}>
              <Input id="f-phone" type="tel" className="h-9" maxLength={40} value={draft.customerPhone} onChange={e => set("customerPhone", e.target.value)} autoComplete="off" {...err("phone")} />
            </FormField>
          </fieldset>

          <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Legend>{t.delivery}</Legend>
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
            <FormField label={t.date} id="f-date">
              <Input id="f-date" type="date" className="h-9" value={draft.deliveryDate} onChange={e => set("deliveryDate", e.target.value)} />
            </FormField>
            <FormField label={t.slot} id="f-slot">
              <Choice className="h-9 w-full min-w-0" id="f-slot" value={draft.deliverySlot} onChange={v => set("deliverySlot", v)} options={[...new Set([...t.slots, draft.deliverySlot])].map(s => ({ value: s, label: s }))} />
            </FormField>
            <FormField label={t.payment} id="f-payment" className="sm:col-span-2">
              <Choice<PaymentMethod> className="h-9 w-full min-w-0" id="f-payment" value={draft.paymentMethod} onChange={v => set("paymentMethod", v)} options={options(labels.paymentMethod)} />
            </FormField>
          </fieldset>
        </div>

        <FormField label={t.notes} id="f-notes" className="lg:col-span-2">
          <Textarea id="f-notes" maxLength={500} value={draft.notes} onChange={e => set("notes", e.target.value)} />
        </FormField>
      </div>

      <footer
        className={cn(
          "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5",
          // En la página queda a mano con muchos artículos; en el teléfono, por encima de la barra inferior.
          page
            ? "sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 mt-4 rounded-xl bg-background/85 shadow-raised ring-1 ring-foreground/10 backdrop-blur-md md:bottom-4"
            : "border-t",
        )}
      >
        <p role="status" className="w-full text-[0.8125rem] font-medium text-warning-ink empty:hidden">
          {missing > 0 && fill(t.missing[missing === 1 ? 0 : 1], { count: missing, store: storeName(storeId) })}
        </p>
        {failure && <div className="w-full"><FormError>{failure}</FormError></div>}
        <span className="mr-auto flex flex-col">
          <span className="text-xs text-muted-foreground">{t.total}</span>
          <b className="text-base font-semibold tabular-nums">{formatCurrency(total)}</b>
        </span>
        {order && <Button variant="ghost" className="max-sm:hidden" onClick={onBack}>{t.back}</Button>}
        <Button variant="primary" className="px-4 max-sm:flex-1" disabled={saving} onClick={submit}>
          {saving ? t.saving : order ? t.save : t.create}
        </Button>
      </footer>
    </div>
  )
}
