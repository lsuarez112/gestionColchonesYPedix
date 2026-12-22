// Variantes de un artículo: versiones que se eligen al vender (con esquineros, otra tela). Comparten su código y cada una
// tiene su stock.
import { Link } from "react-router"
import { Pencil, Plus, Trash2 } from "lucide-react"
import type { Product, ProductVariant, Store, StoreStock } from "@/api/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { fill, formatCurrency, plural } from "@/lib/format"
import { can } from "@/lib/permissions"
import { stockOf } from "@/lib/stock"
import { cn } from "@/lib/utils"
import copy from "./copy.json"

const t = copy.variants
const MAX = 30

/** Una variante en el formulario. Sin `id`, todavía no se guardó. */
export interface VariantDraft {
  id?: number
  /** Para la lista de React: las nuevas no tienen id. */
  key: string
  name: string
  /** Como se escribe ("80.000,50"). Vacío: el del artículo. */
  price: string
  active: boolean
  stock: StoreStock[]
}

/** "489.900,50" → 489900.5 (punto de miles, coma decimal). Vacío: null. */
export const parsePrice = (text: string) => (text.trim() ? Number(text.replace(/[$.\s]/g, "").replace(",", ".")) : null)
const priceText = (price: number | null) => (price === null ? "" : String(price).replace(".", ","))

let drafts = 0
export const variantDrafts = (variants: ProductVariant[] = []): VariantDraft[] =>
  variants.map(v => ({ ...v, price: priceText(v.price), key: `v${v.id}` }))

/** Unidades físicas, en todos los depósitos. */
export const unitsOf = (v: Pick<VariantDraft, "stock">) => v.stock.reduce((n, s) => n + s.onHand, 0)

/** Lo que espera la API: la lista entera, en orden. Sin permiso de Precios no se manda el precio: queda el que tenía. */
export const variantsBody = (list: VariantDraft[], withPrices: boolean) =>
  list.map(({ id, name, price, active }) => ({
    ...(id !== undefined && { id }),
    name: name.trim(),
    ...(withPrices && { price: parsePrice(price) }),
    active,
  }))

/** Texto del error, o "" si la lista se puede guardar. */
export function variantsError(list: VariantDraft[]) {
  const names = list.map(v => v.name.trim().toLowerCase())
  if (names.some(n => !n)) return t.errors.empty
  if (list.some(v => { const p = parsePrice(v.price); return p !== null && !(p >= 0) })) return t.errors.price
  return new Set(names).size === names.length ? "" : t.errors.repeated
}

export function VariantsField({ value, onChange, onRemove, stores, disabled, error, editPrice, basePrice }: {
  value: VariantDraft[]
  onChange: (list: VariantDraft[]) => void
  onRemove: (variant: VariantDraft) => void
  /** Para decir cuánto hay de cada una en cada depósito. */
  stores: Store[]
  disabled?: boolean
  error?: string
  /** Con permiso de Precios se ve y se cambia el precio propio. */
  editPrice: boolean
  /** El del artículo, que vale si la variante no tiene uno. */
  basePrice: number | null
}) {
  const set = (key: string, patch: Partial<VariantDraft>) => onChange(value.map(v => (v.key === key ? { ...v, ...patch } : v)))
  const add = () => {
    const key = `new${++drafts}`
    onChange([...value, { key, name: "", price: "", active: true, stock: [] }])
    requestAnimationFrame(() => document.getElementById(`variant-${key}`)?.focus())
  }

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby="p-variants-help">
      <legend className="sr-only">{t.title}</legend>
      <p id="p-variants-help" className="text-xs text-muted-foreground text-pretty">{t.hint}</p>
      {value.length > 0 && (
        <ul className="flex flex-col gap-2">
          {value.map(v => (
            <li key={v.key} className="flex flex-wrap items-center gap-2 border-b pb-3">
              <Input
                id={`variant-${v.key}`}
                className="h-11 min-w-0 flex-1 max-md:basis-full md:h-9"
                aria-label={t.name}
                aria-invalid={(!!error && !v.name.trim()) || undefined}
                placeholder={t.placeholder}
                disabled={disabled}
                value={v.name}
                maxLength={80}
                autoComplete="off"
                onChange={e => set(v.key, { name: e.target.value })}
              />
              {editPrice && (
                <Input
                  className="h-11 text-right tabular-nums max-md:w-auto max-md:flex-1 md:h-9 md:w-28 md:shrink-0"
                  inputMode="decimal"
                  aria-label={fill(t.price, { name: v.name || t.name })}
                  aria-invalid={(!!error && parsePrice(v.price) !== null && !(parsePrice(v.price)! >= 0)) || undefined}
                  placeholder={basePrice !== null && basePrice >= 0 ? formatCurrency(basePrice) : t.samePrice}
                  disabled={disabled}
                  value={v.price}
                  autoComplete="off"
                  onChange={e => set(v.key, { price: e.target.value })}
                />
              )}
              <Switch
                aria-label={fill(t.active, { name: v.name || t.name })}
                disabled={disabled}
                checked={v.active}
                onCheckedChange={active => set(v.key, { active })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label={fill(t.remove, { name: v.name || t.name })}
                disabled={disabled}
                onClick={() => onRemove(v)}
              >
                <Trash2 className="text-delete-ink" />
              </Button>
              {v.id !== undefined && (
                <p className="basis-full text-xs text-muted-foreground tabular-nums">
                  {[
                    ...stores.map(store => `${store.name} ${v.stock.find(s => s.storeId === store.id)?.onHand ?? 0}`),
                    fill(t.total, { n: unitsOf(v) }),
                  ].join(" · ")}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="text-xs text-delete-ink">{error}</p>}
      {value.length < MAX && (
        <Button type="button" variant="outline" className="h-11 self-start md:h-9" disabled={disabled} onClick={add}>
          <Plus />{t.add}
        </Button>
      )}
    </fieldset>
  )
}

/** Las variantes y, si queda, lo que no se repartió entre ellas. */
export const variantParts = (product: Product): { id: number | null; name: string; active: boolean }[] =>
  !product.variants.length ? [] : [...product.variants, { id: null, name: t.unsplit, active: true }]

/** Cada variante con lo disponible (en una tienda o en todas), que suma lo del artículo; las desactivadas, tachadas. */
export function VariantBadges({ product, storeId = null }: { product: Product; storeId?: string | null }) {
  return (
    <ul aria-label={t.title} className="flex flex-wrap gap-1.5">
      {variantParts(product).map(({ id, name, active }) => {
        const { onHand, reserved, available } = stockOf(product, storeId, id)
        if (id === null && !onHand && !reserved) return null
        return (
          <li key={id} className="max-w-full">
            <Badge variant={id === null ? "warning" : active ? "outline" : "neutral"} className="max-w-full">
              <span className={cn("truncate", !active && "line-through")}>{name}</span>
              <span className="font-semibold tabular-nums">{available}<span className="sr-only"> {t.units}{!active && `, ${t.inactive}`}</span></span>
            </Badge>
          </li>
        )
      })}
    </ul>
  )
}

/** En la ficha de un artículo: cuántas variantes tiene, cuáles, y con permiso el paso a su página. */
export function VariantsSummary({ product, link = true }: {
  product: Product
  /** En el formulario va sin enlace: salir perdería lo escrito. */
  link?: boolean
}) {
  const total = product.variants.length
  const canEdit = can("stock", "edit")
  if (!total && !canEdit) return null
  return (
    <section aria-label={t.title} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[0.8125rem] font-medium">{total ? plural(total, t.count[0], t.count[1]) : t.none}</p>
          {!link && <p className="text-xs text-muted-foreground">{t.editElsewhere}</p>}
        </div>
        {link && canEdit && (
          <Button variant="outline" className="h-11 shrink-0 md:h-8" nativeButton={false} render={<Link to={`/catalogo/${encodeURIComponent(product.sku)}/variantes`} />}>
            {total ? <><Pencil />{t.edit}</> : <><Plus />{t.addFirst}</>}
          </Button>
        )}
      </div>
      {total > 0 && <VariantBadges product={product} />}
    </section>
  )
}
