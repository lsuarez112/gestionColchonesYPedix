// Edición de un pedido: cliente, entrega, pago, estado y productos. Lo editado queda en el gestor (nuestra
// base) y se avisa al vendedor; se puede deshacer desde el aviso.
import { type FormEvent, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import type { Catalog, DeliveryMethod, Order, OrderItem, OrderStatus, PaymentMethod } from "@/api/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import labels from "@/data/labels.json"
import { formatCurrency } from "@/lib/format"
import { getOrderPatch, restoreOrderPatch, updateOrder, type OrderPatch } from "@/lib/order-edits"
import { toast } from "@/lib/toast"
import copy from "./copy.json"

const t = copy.edit
const NO_SLOT = t.slots[0]
const options = <K extends string>(map: Record<K, string>) => (Object.entries(map) as [K, string][]).map(([value, label]) => ({ value, label }))

function Choice<T extends string>({ id, value, onChange, items }: { id: string; value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <Select value={value} onValueChange={v => v != null && onChange(v as T)} items={items}>
      <SelectTrigger id={id} className="h-9 w-full"><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {items.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

function Field({ label, htmlFor, error, hint, children, className }: { label: string; htmlFor: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor} className="mb-1.5 text-[0.8125rem]">{label}</Label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="mt-1 text-xs text-delete-ink">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

export function OrderEditForm({ order, catalog, onDone }: { order: Order; catalog: Catalog; onDone: () => void }) {
  const [draft, setDraft] = useState({
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerAddress: order.customerAddress ?? "",
    deliveryMethod: order.deliveryMethod,
    deliveryDate: order.deliveryDate ?? "",
    deliverySlot: order.deliverySlot ?? NO_SLOT,
    paymentMethod: order.paymentMethod,
    status: order.status,
  })
  const [items, setItems] = useState<OrderItem[]>(order.items)
  const [adding, setAdding] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft(d => ({ ...d, [key]: value }))
  const setItem = (sku: string, patch: Partial<OrderItem>) => setItems(list => list.map(i => (i.sku === sku ? { ...i, ...patch } : i)))
  const total = items.reduce((n, i) => n + i.price * i.quantity, 0)
  const available = catalog.products.filter(p => !items.some(i => i.sku === p.sku))

  const validate = () => {
    const e: Record<string, string> = {}
    if (!draft.customerName.trim()) e.name = t.errors.name
    if (draft.customerPhone.replace(/\D/g, "").length < 10) e.phone = t.errors.phone
    if (draft.deliveryMethod === "delivery" && !draft.customerAddress.trim()) e.address = t.errors.address
    if (!items.length) e.items = t.errors.items
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!validate()) return
    // Solo lo que cambió: el resto sigue viniendo de lo leído.
    const next: OrderPatch = {
      customerName: draft.customerName.trim(),
      customerPhone: draft.customerPhone.replace(/\D/g, ""),
      customerAddress: draft.deliveryMethod === "delivery" ? draft.customerAddress.trim() : null,
      deliveryMethod: draft.deliveryMethod,
      deliveryDate: draft.deliveryDate || null,
      deliverySlot: draft.deliverySlot === NO_SLOT ? null : draft.deliverySlot,
      paymentMethod: draft.paymentMethod,
      status: draft.status,
      items,
    }
    const changed = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(order[k as keyof Order] ?? null)),
    ) as OrderPatch
    if (!Object.keys(changed).length) {
      toast(t.noChanges)
      onDone()
      return
    }
    const previous = getOrderPatch(order.number)
    updateOrder(order.number, changed)
    toast.success(t.saved, {
      description: t.savedDescription.replace("{number}", order.number),
      action: { label: t.undo, onClick: () => restoreOrderPatch(order.number, previous) },
    })
    onDone()
  }

  const err = (k: string) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `f-${k}-error` } : {})

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-4">
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t.customer}</legend>
          <Field label={t.name} htmlFor="f-name" error={errors.name}>
            <Input id="f-name" className="h-9" value={draft.customerName} onChange={e => set("customerName", e.target.value)} autoComplete="off" {...err("name")} />
          </Field>
          <Field label={t.phone} htmlFor="f-phone" error={errors.phone} hint={t.phoneHint}>
            <Input id="f-phone" className="h-9" inputMode="tel" value={draft.customerPhone} onChange={e => set("customerPhone", e.target.value)} {...err("phone")} />
          </Field>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t.delivery}</legend>
          <Field label={t.method} htmlFor="f-method">
            <Choice<DeliveryMethod> id="f-method" value={draft.deliveryMethod} onChange={v => set("deliveryMethod", v)} items={options(labels.deliveryMethod)} />
          </Field>
          <Field label={t.address} htmlFor="f-address" error={errors.address}>
            <Input id="f-address" className="h-9" value={draft.customerAddress} disabled={draft.deliveryMethod !== "delivery"} onChange={e => set("customerAddress", e.target.value)} {...err("address")} />
          </Field>
          <Field label={t.date} htmlFor="f-date">
            <Input id="f-date" type="date" className="h-9" value={draft.deliveryDate} onChange={e => set("deliveryDate", e.target.value)} />
          </Field>
          <Field label={t.slot} htmlFor="f-slot">
            <Choice id="f-slot" value={draft.deliverySlot} onChange={v => set("deliverySlot", v)} items={t.slots.map(s => ({ value: s, label: s }))} />
          </Field>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t.payment}</legend>
          <Field label={t.payment} htmlFor="f-payment">
            <Choice<PaymentMethod> id="f-payment" value={draft.paymentMethod} onChange={v => set("paymentMethod", v)} items={options(labels.paymentMethod)} />
          </Field>
          <Field label={t.status} htmlFor="f-status">
            <Choice<OrderStatus> id="f-status" value={draft.status} onChange={v => set("status", v)} items={options(labels.orderStatus)} />
          </Field>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t.products}</legend>
          <ul className="flex flex-col divide-y rounded-lg ring-1 ring-foreground/10">
            {items.map(item => (
              <li key={item.sku} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 p-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem_auto]">
                <span className="min-w-0">
                  <span className="block truncate">{item.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                </span>
                <Button type="button" variant="ghost" size="icon-sm" className="text-delete-ink sm:order-last" aria-label={t.remove.replace("{name}", item.name)} onClick={() => setItems(list => list.filter(i => i.sku !== item.sku))}>
                  <Trash2 />
                </Button>
                <Input type="number" min={1} aria-label={`${t.quantity}: ${item.name}`} className="h-9 tabular-nums" value={item.quantity}
                  onChange={e => setItem(item.sku, { quantity: Math.max(1, Number(e.target.value) || 1) })} />
                <Input type="number" min={0} step={100} aria-label={`${t.price}: ${item.name}`} className="h-9 tabular-nums" value={item.price}
                  onChange={e => setItem(item.sku, { price: Math.max(0, Number(e.target.value) || 0) })} />
              </li>
            ))}
          </ul>
          {errors.items && <p className="text-xs text-delete-ink">{errors.items}</p>}
          {available.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Select value={adding} onValueChange={v => setAdding(String(v ?? ""))} items={available.map(p => ({ value: p.sku, label: p.name }))}>
                <SelectTrigger aria-label={t.add} className="h-9 min-w-0 flex-1"><SelectValue placeholder={t.addPlaceholder} /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {available.map(p => <SelectItem key={p.sku} value={p.sku}>{p.name} · {formatCurrency(p.price)}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" disabled={!adding} onClick={() => {
                const p = catalog.products.find(x => x.sku === adding)
                if (p) setItems(list => [...list, { sku: p.sku, name: p.name, price: p.price, quantity: 1 }])
                setAdding("")
              }}>
                <Plus />{t.add}
              </Button>
            </div>
          )}
          <p className="flex items-baseline justify-between font-medium">
            <span>{t.total}</span>
            <span className="tabular-nums">{formatCurrency(total)}</span>
          </p>
        </fieldset>
      </div>

      <footer className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">
        <Button type="button" variant="ghost" onClick={onDone}>{t.back}</Button>
        <Button type="submit" variant="primary">{t.save}</Button>
      </footer>
    </form>
  )
}
