// Agregar artículos a un pedido: por nombre o código, o leyéndolos con la cámara o la pistola.
// Al escribir se abre un desplegable con los resultados: se tildan varios (también de búsquedas
// distintas) y se agregan juntos, o se agregan todos los resultados de una vez.
import { useState } from "react"
import { ListPlus, Plus, ScanBarcode, Search, X } from "lucide-react"
import type { Product, ProductVariant } from "@/api/types"
import { ScannerView } from "@/components/scanner/scanner-view"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { findProduct, parseCode } from "@/lib/codes"
import { searchProducts } from "@/features/stock/stock-utils"
import { fill, formatCurrency } from "@/lib/format"
import { cn } from "@/lib/utils"
import copy from "./copy.json"

const t = copy.form
const p = t.picker
const RESULTS = 30

/** Lo tildado: el artículo solo, o una de sus variantes. */
type Pick = { product: Product; variant?: ProductVariant }
const pickKey = (product: Product, variant?: ProductVariant) => (variant ? `${product.sku}:${variant.id}` : product.sku)

export function ProductPicker({ products, available, onAdd, invalid, single }: {
  products: Product[]
  /** Se elige uno y listo, en vez de tildar varios. */
  single?: boolean
  /** Unidades que hay en la tienda del pedido (del artículo o de una variante); null si todavía no se sabe de cuál sale. */
  available: (product: Product, variant?: ProductVariant) => number | null
  /** Suma una unidad (del artículo o de una de sus variantes) y devuelve cuántas quedaron. */
  onAdd: (product: Product, variant?: ProductVariant) => number
  invalid: boolean
}) {
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  // Se conserva entre búsquedas: se busca "colchón", se tilda, se busca "almohada", se tilda, y se agregan juntos.
  const [picked, setPicked] = useState<Map<string, Pick>>(new Map())

  // Sin escribir no se sugiere nada: el orden del catálogo no dice qué se quiere agregar.
  const searching = query.trim().length > 0
  const matches = searching ? searchProducts(products, query) : []
  const results = matches.slice(0, RESULTS)

  const toggle = (product: Product, variant?: ProductVariant) =>
    single ? add(product, variant) : setPicked(prev => {
      const next = new Map(prev)
      const key = pickKey(product, variant)
      if (next.has(key)) next.delete(key)
      else next.set(key, { product, variant })
      return next
    })
  const addMany = (list: Pick[]) => {
    if (!list.length) return
    const [quantity] = list.map(x => onAdd(x.product, x.variant))
    const first = list[0]
    const name = first.variant ? `${first.product.name} · ${first.variant.name}` : first.product.name
    setResult({ ok: true, text: list.length === 1 ? fill(t.scanned, { name, quantity }) : fill(p.added, { count: list.length }) })
    setPicked(new Map())
    setQuery("")
    setOpen(false)
  }
  const add = (product: Product, variant?: ProductVariant) => addMany([{ product, variant }])
  const onCode = (text: string) => {
    const target = parseCode(text)
    const product = target.kind === "product" && findProduct(products, target.code)
    if (product) add(product)
    else setResult({ ok: false, text: t.unknown })
    return !!product
  }

  const showMenu = open && (searching || picked.size > 0)

  return (
    <div className="relative flex flex-col gap-2" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      {scanning && <ScannerView onCode={onCode} result={result} />}
      <p role="status" className="sr-only">{!scanning && result?.text}</p>
      {scanning && <Button variant="outline" className="h-10" onClick={() => setScanning(false)}><X />{t.stopScan}</Button>}
      {/* Con el lector abierto, escribir un código va en su propio campo. */}
      <div className="flex gap-2" hidden={scanning}>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            role="combobox"
            aria-expanded={showMenu}
            aria-controls="product-results"
            aria-label={single ? p.searchOne : t.search}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "f-items-help" : undefined}
            placeholder={single ? p.searchOne : t.search}
            autoComplete="off"
            enterKeyHint="done"
            className="h-10 scroll-mt-40 pl-9"
            onFocus={e => {
              setOpen(true)
              // Con el teclado del celular abierto, los resultados tienen que quedar a la vista.
              if (window.matchMedia("(pointer: coarse)").matches) e.currentTarget.scrollIntoView({ block: "start", behavior: "smooth" })
            }}
            onChange={e => { setQuery(e.target.value); setOpen(true) }}
            onKeyDown={e => {
              if (e.key === "Escape") return setOpen(false)
              if (e.key !== "Enter") return
              e.preventDefault()
              // La pistola manda el código y Enter: entra directo. Con algo tildado, Enter agrega lo tildado.
              const product = findProduct(products, query)
              if (product) add(product)
              else if (picked.size) addMany([...picked.values()])
              else if (results.length === 1) add(results[0])
            }}
          />
        </div>
        <Button variant="outline" className="h-10 px-3" aria-label={t.scan} onClick={() => setScanning(true)}>
          <ScanBarcode />
        </Button>
      </div>

      {showMenu && (
        // mousedown: el foco queda en el buscador y el desplegable no se cierra antes del toque.
        <div
          id="product-results"
          className="absolute inset-x-0 top-12 z-30 flex max-h-[min(26rem,60dvh)] flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-raised ring-1 ring-foreground/10"
          onMouseDown={e => e.preventDefault()}
        >
          <ul className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain" aria-label={p.results}>
            {results.map(product => {
              const n = available(product)
              const variants = product.variants.filter(v => v.active)
              const checked = picked.has(pickKey(product))
              return (
                <li key={product.sku}>
                  <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/60", checked && "bg-muted/40")}>
                    <Checkbox checked={checked} onCheckedChange={() => toggle(product)} aria-label={product.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block wrap-anywhere text-pretty">{product.name}</span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        <span className="font-mono">{product.sku}</span>
                        {product.price !== null && ` · ${formatCurrency(product.price)}`}
                        {n !== null && ` · ${fill(t.available, { count: n })}`}
                      </span>
                    </span>
                    {/* Uno solo, sin tildar: entra directo. */}
                    {!single && (
                      <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={fill(p.addOne, { name: product.name })} onClick={e => { e.preventDefault(); add(product) }}>
                        <Plus />
                      </Button>
                    )}
                  </label>
                  {/* Las variantes, debajo de su artículo, cada una con lo que hay. */}
                  {variants.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5 px-3 pb-2.5 pl-10">
                      {variants.map(v => {
                        const on = picked.has(pickKey(product, v))
                        const left = available(product, v)
                        return (
                          <li key={v.id}>
                            <label className={cn("inline-flex h-9 max-w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-[0.8125rem] ring-1 ring-foreground/15 hover:bg-muted/60", on && "bg-muted ring-foreground/30")}>
                              <Checkbox checked={on} onCheckedChange={() => toggle(product, v)} aria-label={fill(t.addVariant, { name: product.name, variant: v.name })} />
                              <span className="truncate">{v.name}</span>
                              {left !== null && <span className="text-muted-foreground tabular-nums">{left}</span>}
                              {v.price !== null && v.price !== product.price && <span className="text-muted-foreground tabular-nums">{formatCurrency(v.price)}</span>}
                            </label>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </li>
              )
            })}
            {searching && !results.length && <li className="px-3 py-3 text-sm text-muted-foreground">{t.noResults}</li>}
            {matches.length > RESULTS && <li className="px-3 py-2 text-xs text-muted-foreground">{fill(p.more, { count: matches.length - RESULTS })}</li>}
          </ul>

          <div hidden={single} className={cn("flex flex-wrap items-center gap-2 border-t bg-surface-2 px-3 py-2", single && "hidden")}>
            {picked.size > 0 && (
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setPicked(new Map())}>
                {p.clear}
              </Button>
            )}
            <span className="flex-1" />
            {results.length > 1 && (
              <Button type="button" variant="outline" size="sm" onClick={() => addMany(results.map(product => ({ product })))}>
                <ListPlus />{fill(p.addAll, { count: results.length })}
              </Button>
            )}
            <Button type="button" variant="primary" size="sm" disabled={!picked.size} onClick={() => addMany([...picked.values()])}>
              <Plus />{picked.size ? fill(picked.size === 1 ? p.addPicked[0] : p.addPicked[1], { count: picked.size }) : p.pickHint}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
