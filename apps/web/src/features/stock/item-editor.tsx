// Artículos con cantidades (documentos y etiquetas): buscador que también acepta un lector USB o Bluetooth
// (escribe el código y manda Enter) y botones grandes para sumar y restar.
import { useState, type KeyboardEvent } from "react"
import { Minus, Plus, Search, Trash2 } from "lucide-react"
import type { Product } from "@/api/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { findProduct } from "@/lib/codes"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { searchProducts } from "./stock-utils"

const t = copy.items
const MAX_RESULTS = 30
const MAX_QUANTITY = 99_999

/** `quantity` null: falta escribirla (en un conteo no hay un valor por defecto seguro). */
export interface DraftItem {
  sku: string
  quantity: number | null
}

export interface ItemNote {
  text: string
  error?: boolean
}

export function ItemEditor({ products, items, onChange, note, count = false, invalid = false }: {
  products: Product[]
  items: DraftItem[]
  onChange: (items: DraftItem[]) => void
  /** Aclaración por artículo (lo disponible, lo que falta). Sin cantidad en los resultados de la búsqueda. */
  note?: (product: Product, quantity: number | null) => ItemNote | null
  /** Conteo: el cero vale y lo agregado arranca sin cantidad. */
  count?: boolean
  invalid?: boolean
}) {
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const results = searchProducts(products.filter(p => p.active || p.stock.some(s => s.onHand > 0)), query)

  const setQuantity = (sku: string, quantity: number | null) => onChange(items.map(i => (i.sku === sku ? { sku, quantity } : i)))
  const add = (product: Product) => {
    const current = items.find(i => i.sku === product.sku)
    if (current) setQuantity(product.sku, (current.quantity ?? 0) + 1)
    else onChange([{ sku: product.sku, quantity: count ? null : 1 }, ...items])
    setAnnouncement(t.added.replace("{name}", product.name))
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
    const product = query.trim() ? (findProduct(products, query) ?? results[0]) : undefined
    if (product) add(product)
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
            {results.slice(0, MAX_RESULTS).map(product => {
              const info = note?.(product, null)
              return (
                <li key={product.sku}>
                  <button
                    type="button"
                    onClick={() => add(product)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted active:bg-muted"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug">{product.name}</span>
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
          {items.map(({ sku, quantity }) => {
            const product = products.find(p => p.sku === sku)
            const name = product?.name ?? sku
            const info = product && note?.(product, quantity)
            const last = (quantity ?? 0) <= (count ? 0 : 1)
            return (
              <li key={sku} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2.5 pr-2 pl-3">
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
                  onClick={() => (last ? onChange(items.filter(i => i.sku !== sku)) : setQuantity(sku, quantity! - 1))}
                >
                  {last ? <Trash2 /> : <Minus />}
                </Button>
                <Input
                  inputMode="numeric"
                  value={quantity ?? ""}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D/g, "")
                    setQuantity(sku, digits ? Math.min(Number(digits), MAX_QUANTITY) : null)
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
                  onClick={() => setQuantity(sku, Math.min((quantity ?? 0) + 1, MAX_QUANTITY))}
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
