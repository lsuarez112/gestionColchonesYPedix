import { useState, type FormEvent } from "react"
import { mutate, type ApiError, type Product } from "@/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { formatCurrency } from "@/lib/format"
import copy from "./copy.json"
import { FormField } from "@/components/domain/form-fields"
import { PanelBody, PanelFooter, PanelHeader } from "./panel-dialog"

const t = copy.form
/** "489.900,50" → 489900.5 (como se escribe acá: punto de miles, coma decimal). */
const parsePrice = (text: string) => Number(text.replace(/[$.\s]/g, "").replace(",", "."))

/** Alta (sin `product`, con el código de fábrica recién leído si viene de escanear) o edición de un artículo. */
export function ProductForm({ product, barcode = "", onDone, onCancel }: {
  product?: Product
  barcode?: string
  onDone: (product: Product) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState({
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    price: product ? String(product.price).replace(".", ",") : "",
    minStock: String(product?.minStock ?? 0),
    barcode: product?.barcode ?? barcode,
    active: product?.active ?? true,
  })
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState("")
  const set = (patch: Partial<typeof draft>) => setDraft(d => ({ ...d, ...patch }))

  const price = parsePrice(draft.price)
  const errors = {
    name: draft.name.trim() ? "" : t.errors.name,
    sku: /^[A-Z0-9._-]{1,40}$/.test(draft.sku) ? "" : t.errors.sku,
    price: draft.price.trim() && price >= 0 ? "" : t.errors.price,
    minStock: /^\d{1,5}$/.test(draft.minStock) ? "" : t.errors.minStock,
  }
  const control = (key: keyof typeof errors, hint?: boolean) => ({
    id: `p-${key}`,
    className: "h-11 md:h-9",
    autoComplete: "off",
    "aria-invalid": (tried && !!errors[key]) || undefined,
    "aria-describedby": hint || (tried && errors[key]) ? `p-${key}-help` : undefined,
  })
  const field = (key: keyof typeof errors) => ({ id: `p-${key}`, label: t[key], error: tried ? errors[key] : "" })

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    const firstError = (Object.keys(errors) as (keyof typeof errors)[]).find(k => errors[k])
    if (firstError) return document.getElementById(`p-${firstError}`)?.focus()
    const body = { name: draft.name.trim(), price, minStock: Number(draft.minStock), barcode: draft.barcode.trim() || null }
    setSaving(true)
    setFailure("")
    try {
      const saved = product
        ? await mutate<Product>("PATCH", `/products/${encodeURIComponent(product.sku)}`, { ...body, active: draft.active })
        : await mutate<Product>("POST", "/products", { ...body, sku: draft.sku })
      onDone(saved)
    } catch (error) {
      setFailure((error as ApiError).message)
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title={product ? t.editTitle : t.newTitle} description={product ? <span className="font-mono">{product.sku}</span> : t.newDescription} />
      <PanelBody>
        <div className="flex flex-col gap-4">
          <FormField {...field("name")}>
            <Input {...control("name")} value={draft.name} onChange={e => set({ name: e.target.value })} maxLength={120} />
          </FormField>
          {!product && (
            <FormField {...field("sku")} hint={t.skuHint}>
              <Input
                {...control("sku", true)}
                value={draft.sku}
                onChange={e => set({ sku: e.target.value.toUpperCase().replace(/\s/g, "-") })}
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={40}
              />
            </FormField>
          )}
          <div className="flex gap-3">
            <FormField {...field("price")} hint={price > 0 && formatCurrency(price)}>
              <Input {...control("price")} inputMode="decimal" value={draft.price} onChange={e => set({ price: e.target.value })} />
            </FormField>
            <FormField {...field("minStock")} hint={t.minStockHint}>
              <Input {...control("minStock", true)} inputMode="numeric" value={draft.minStock} onChange={e => set({ minStock: e.target.value })} onFocus={e => e.currentTarget.select()} />
            </FormField>
          </div>
          <FormField id="p-barcode" label={t.barcode}>
            <Input id="p-barcode" className="h-11 md:h-9" value={draft.barcode} onChange={e => set({ barcode: e.target.value })} autoComplete="off" spellCheck={false} maxLength={80} />
          </FormField>
          {product && (
            <label className="flex min-h-11 items-center justify-between gap-4">
              <span>
                <span className="block text-[0.8125rem] font-medium">{t.active}</span>
                <span className="block text-xs text-muted-foreground">{t.activeHint}</span>
              </span>
              <Switch checked={draft.active} onCheckedChange={active => set({ active })} />
            </label>
          )}
        </div>
      </PanelBody>
      <PanelFooter error={failure}>
        <Button type="button" variant="neutral" onClick={onCancel}>{t.cancel}</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? t.saving : t.save}</Button>
      </PanelFooter>
    </form>
  )
}
