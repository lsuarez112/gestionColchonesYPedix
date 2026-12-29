import { useState, type FormEvent } from "react"
import { refreshData, request, type ApiError, type Product } from "@/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { CategoryField } from "@/features/catalog/categories"
import { photoDrafts, PhotoPicker } from "@/features/catalog/photo-picker"
import { VariantsSummary } from "@/features/catalog/variants"
import { formatCurrency } from "@/lib/format"
import { can } from "@/lib/permissions"
import copy from "./copy.json"
import { FormField } from "@/components/domain/form-fields"
import { PanelBody, PanelFooter, PanelHeader } from "./panel-dialog"

const t = copy.form
/** "489.900,50" → 489900.5 (como se escribe acá: punto de miles, coma decimal). */
const parsePrice = (text: string) => Number(text.replace(/[$.\s]/g, "").replace(",", "."))

/**
 * Alta (sin `product`, con el código de fábrica recién leído si viene de escanear) o edición de un artículo.
 * El precio lo cambia quien tiene Precios; el resto, quien tiene Stock. Sin Precios, el alta queda en $0.
 */
export function ProductForm({ product, barcode = "", onDone, onCancel }: {
  product?: Product
  barcode?: string
  onDone: (product: Product) => void
  onCancel: () => void
}) {
  const editStock = can("stock", "edit")
  const editPrice = can("prices", "edit")
  const [draft, setDraft] = useState({
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    price: product?.price != null ? String(product.price).replace(".", ",") : "",
    minStock: String(product?.minStock ?? 0),
    barcode: product?.barcode ?? barcode,
    active: product?.active ?? true,
    description: product?.description ?? "",
    categoryId: product?.categoryId ?? null,
  })
  const [photos, setPhotos] = useState(() => photoDrafts(product?.photos))
  /** Alta que ya se guardó pero a la que le faltó subir una foto: reintentar la modifica, no la vuelve a crear. */
  const [created, setCreated] = useState<Product>()
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState("")
  const set = (patch: Partial<typeof draft>) => setDraft(d => ({ ...d, ...patch }))

  const price = parsePrice(draft.price)
  const errors = {
    name: !editStock || draft.name.trim() ? "" : t.errors.name,
    sku: !editStock || /^[A-Z0-9._-]{1,40}$/.test(draft.sku) ? "" : t.errors.sku,
    price: !editPrice || (draft.price.trim() && price >= 0) ? "" : t.errors.price,
    minStock: !editStock || /^\d{1,5}$/.test(draft.minStock) ? "" : t.errors.minStock,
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
    const body = {
      ...(editStock && {
        name: draft.name.trim(),
        minStock: Number(draft.minStock),
        barcode: draft.barcode.trim() || null,
        description: draft.description.trim(),
        categoryId: draft.categoryId,
      }),
      ...(editPrice && { price }),
    }
    setSaving(true)
    setFailure("")
    let uploading = false
    try {
      const target = product ?? created
      const url = `/products/${encodeURIComponent(target?.sku ?? draft.sku)}`
      const kept = photos.flatMap(p => p.id ?? [])
      const saved = target
        ? await request<Product>("PATCH", url, { ...body, ...(editStock && { active: draft.active, photos: kept }) })
        : await request<Product>("POST", "/products", { ...body, sku: draft.sku })
      if (!target) setCreated(saved)
      uploading = true
      const ids = [...kept]
      const order: string[] = []
      for (const photo of photos) {
        let { id } = photo
        if (!id) {
          const uploaded = (await request<{ id: string }>("POST", `${url}/photos`, photo.blob)).id
          // Sin la chica se ve igual, con la grande: no vale frenar el guardado por eso.
          await request("POST", `/photos/${uploaded}/thumbnail`, photo.thumbnail).catch(() => {})
          // Anotada enseguida: si falla la siguiente, reintentar no la sube dos veces.
          setPhotos(now => now.map(p => (p.url === photo.url ? { ...p, id: uploaded } : p)))
          ids.push(uploaded)
          id = uploaded
        }
        order.push(id)
      }
      // Las subidas quedan al final: solo si la portada es una nueva hay que reordenar.
      if (order.join() !== ids.join()) await request("PATCH", url, { photos: order })
      onDone({ ...saved, photos: order.length ? order : saved.photos })
    } catch (error) {
      const { message } = error as ApiError
      setFailure(uploading ? `${t.photosFailed} ${message}` : message)
      setSaving(false)
    } finally {
      refreshData()
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title={product ? t.editTitle : t.newTitle} description={product ? <span className="font-mono">{product.sku}</span> : t.newDescription} />
      <PanelBody>
        {/* En escritorio, fotos y cómo se vende a la izquierda, como en la ficha; en el teléfono, primero el nombre. */}
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <FormField {...field("name")} className="flex-none">
              <Input {...control("name")} disabled={!editStock} value={draft.name} onChange={e => set({ name: e.target.value })} maxLength={120} />
            </FormField>
            {!product && (
              <FormField {...field("sku")} hint={t.skuHint} className="flex-none">
                <Input
                  {...control("sku", true)}
                  disabled={!!created}
                  value={draft.sku}
                  onChange={e => set({ sku: e.target.value.toUpperCase().replace(/\s/g, "-") })}
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={40}
                />
              </FormField>
            )}
            <CategoryField value={draft.categoryId} onChange={categoryId => set({ categoryId })} disabled={!editStock} />
            <FormField id="p-description" label={t.description}>
              <Textarea id="p-description" disabled={!editStock} className="max-h-60 min-h-24 flex-1" value={draft.description} onChange={e => set({ description: e.target.value })} maxLength={2000} />
            </FormField>
            {product && <VariantsSummary product={product} link={false} />}
          </div>
          <div className="flex flex-col gap-4 md:order-first">
            <PhotoPicker photos={photos} onChange={setPhotos} disabled={!editStock || saving} />
            <div className="flex gap-3">
              {editPrice && (
                <FormField {...field("price")} hint={price > 0 && formatCurrency(price)}>
                  <Input {...control("price")} inputMode="decimal" value={draft.price} onChange={e => set({ price: e.target.value })} />
                </FormField>
              )}
              <FormField {...field("minStock")} hint={t.minStockHint}>
                <Input {...control("minStock", true)} disabled={!editStock} inputMode="numeric" value={draft.minStock} onChange={e => set({ minStock: e.target.value })} onFocus={e => e.currentTarget.select()} />
              </FormField>
            </div>
            <FormField id="p-barcode" label={t.barcode} className="flex-none">
              <Input id="p-barcode" disabled={!editStock} className="h-11 md:h-9" value={draft.barcode} onChange={e => set({ barcode: e.target.value })} autoComplete="off" spellCheck={false} maxLength={80} />
            </FormField>
            {product && (
              <label className="flex min-h-11 items-center justify-between gap-4">
                <span>
                  <span className="block text-[0.8125rem] font-medium">{t.active}</span>
                  <span className="block text-xs text-muted-foreground">{t.activeHint}</span>
                </span>
                <Switch disabled={!editStock} checked={draft.active} onCheckedChange={active => set({ active })} />
              </label>
            )}
          </div>
        </div>
      </PanelBody>
      <PanelFooter error={failure}>
        <Button type="button" variant="neutral" onClick={onCancel}>{t.cancel}</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? t.saving : t.save}</Button>
      </PanelFooter>
    </form>
  )
}
