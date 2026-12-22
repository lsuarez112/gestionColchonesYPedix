// Artículos con cantidades (documentos y etiquetas): buscador que también acepta un lector USB o Bluetooth
// (escribe el código y manda Enter) y botones grandes para sumar y restar.
import { useState, type KeyboardEvent } from "react"
import { Minus, Plus, Search, Trash2 } from "lucide-react"
import type { Product } from "@/api/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { findProduct } from "@/lib/codes"
import { itemLabel, lineKey } from "@/features/orders/order-rules"
import type { VariantChoice } from "@/lib/stock"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { searchProducts } from "./stock-utils"

const t = copy.items
const MAX_RESULTS = 30
const MAX_QUANTITY = 99_999

/** `quantity` null: falta escribirla (en un conteo no hay un valor por defecto seguro). */
export interface DraftItem {
  sku: string
  variantId?: number | null
  quantity: number | null
}

export interface ItemNote {
  text: string
  error?: boolean
}

/** Sin `choices`, el artículo entero: en las etiquetas no hay variantes. */
const WHOLE: VariantChoice[] = [{ id: null, name: "" }]
const wholeOnly = () => WHOLE

export function ItemEditor({ products, items, onChange, choices = wholeOnly, initialQuery = "", note, count = false, invalid = false }: {
  products: Product[]
  items: DraftItem[]
  onChange: (items: DraftItem[]) => void
  /** Con qué variantes se puede cargar cada artículo: va un resultado por cada una. */
  choices?: (product: Product) => VariantChoice[]
  /** Arranca con esta búsqueda abierta: para elegir la variante del artículo con que se llegó. */
  initialQuery?: string
  /** Aclaración por renglón (lo disponible, lo que falta). Sin cantidad en los resultados de la búsqueda. */
  note?: (product: Product, variantId: number | null, quantity: number | null) => ItemNote | null
  /** Conteo: el cero vale y lo agregado arranca sin cantidad. */
  count?: boolean
  invalid?: boolean
}) {
  const [query, setQuery] = useState(initialQuery)
  const [open, setOpen] = useState(!!initialQuery)
  const [announcement, setAnnouncement] = useState("")
  const labelOf = (product: Product, choice: VariantChoice) =>
    itemLabel({ name: product.name, variant: choice.name || (choices !== wholeOnly && product.variants.length ? t.unsplit : "") })
  const results = searchProducts(products.filter(p => p.active || p.stock.some(s => s.onHand > 0)), query)
    .slice(0, MAX_RESULTS + 1)
    .flatMap(product => choices(product).map(choice => ({ product, choice })))

  const setQuantity = (key: string, quantity: number | null) => onChange(items.map(i => (lineKey(i) === key ? { ...i, quantity } : i)))
  const add = ({ product, choice }: (typeof results)[number]) => {
    const line = { sku: product.sku, variantId: choice.id }
    const current = items.find(i => lineKey(i) === lineKey(line))
    if (current) setQuantity(lineKey(line), (current.quantity ?? 0) + 1)
    else onChange([{ ...line, quantity: count ? null : 1 }, ...items])
    setAnnouncement(t.added.replace("{name}", labelOf(product, choice)))
    setQuery("")
    setOpen(false) // a la vista lo que se agregó; escribir o tocar el buscador los abre de nuevo
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation() // cierra los resultados, no el diálogo
      setOpen(false)
    }
    if (event.key !== "Enter") return
    event.preventDefault() // no envía el formulario
    if (!query.trim()) return
    const product = findProduct(products, query) ?? results[0]?.product
    const [choice, ...others] = product ? choices(product) : []
    if (!product || !choice) return
    if (!others.length) return add({ product, choice })
    // El código no dice cuál variante es: quedan a la vista para tocar una.
    setQuery(product.sku)
    setOpen(true)
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative scroll-mt-20"
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
      >
        <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true) }}
          onClick={() => setOpen(true)}
          onFocus={e => {
            setOpen(true)
            // Deja lugar para los resultados arriba del teclado.
            if (window.matchMedia("(pointer: coarse)").matches) e.currentTarget.parentElement?.scrollIntoView({ block: "start" })
          }}
          onKeyDown={onKeyDown}
          placeholder={t.search}
          aria-label={t.search}
          aria-invalid={invalid && !items.length ? true : undefined}
          autoComplete="off"
          enterKeyHint="done"
          className="h-11 bg-background pl-9"
        />
        {open && (
          <ul
            // El foco queda en el buscador al tocar un resultado: se cargan varios seguidos sin cerrar el teclado.
            onMouseDown={e => e.preventDefault()}
            className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 shadow-md ring-1 ring-foreground/10"
          >
            {results.slice(0, MAX_RESULTS).map(result => {
              const { product, choice } = result
              const info = note?.(product, choice.id, null)
              return (
                <li key={lineKey({ sku: product.sku, variantId: choice.id })}>
                  <button
                    type="button"
                    onClick={() => add(result)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted active:bg-muted"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug">{labelOf(product, choice)}</span>
                      <span className="block text-xs text-muted-foreground">
                        <span className="font-mono">{product.sku}</span>
                        {info && ` · ${info.text}`}
                      </span>
                    </span>
                    <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
            {!results.length && <li className="px-2.5 py-3 text-sm text-muted-foreground">{t.none.replace("{query}", query.trim())}</li>}
            {results.length > MAX_RESULTS && <li className="px-2.5 py-2 text-xs text-muted-foreground">{t.more}</li>}
          </ul>
        )}
      </div>
      <span aria-live="polite" className="sr-only">{announcement}</span>

      {items.length > 0 && (
        <ul className="flex flex-col divide-y rounded-xl ring-1 ring-foreground/10">
          {items.map(item => {
            const { sku, variantId = null, quantity } = item, key = lineKey(item)
            const product = products.find(p => p.sku === sku)
            const name = product ? labelOf(product, { id: variantId, name: product.variants.find(v => v.id === variantId)?.name ?? "" }) : sku
            const info = product && note?.(product, variantId, quantity)
            const last = (quantity ?? 0) <= (count ? 0 : 1)
            return (
              <li key={key} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2.5 pr-2 pl-3">
                <span className="w-full text-sm leading-snug font-medium">{name}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-xs text-muted-foreground">{sku}</span>
                  {info && <span className={cn("block text-xs", info.error ? "font-medium text-delete-ink" : "text-muted-foreground")}>{info.text}</span>}
                </span>
                <Button
                  type="button"
                  variant={last ? "delete-soft" : "outline"}
                  size="icon"
                  className="size-11"
                  aria-label={(last ? t.remove : t.less).replace("{name}", name)}
                  onClick={() => (last ? onChange(items.filter(i => i !== item)) : setQuantity(key, quantity! - 1))}
                >
                  {last ? <Trash2 /> : <Minus />}
                </Button>
                <Input
                  inputMode="numeric"
                  value={quantity ?? ""}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D/g, "")
                    setQuantity(key, digits ? Math.min(Number(digits), MAX_QUANTITY) : null)
                  }}
                  onFocus={e => e.currentTarget.select()}
                  onKeyDown={e => { if (e.key === "Enter") e.preventDefault() }}
                  aria-label={t.quantity.replace("{name}", name)}
                  aria-invalid={info?.error || (invalid && !quantity && !(count && quantity === 0)) || undefined}
                  className="h-11 w-13 px-1 text-center tabular-nums"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11"
                  aria-label={t.plus.replace("{name}", name)}
                  onClick={() => setQuantity(key, Math.min((quantity ?? 0) + 1, MAX_QUANTITY))}
                >
                  <Plus />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
