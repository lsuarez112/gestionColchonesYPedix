// Agregar artículos a un pedido: por nombre o código, o leyéndolos con la cámara o la pistola.
import { useState } from "react"
import { Plus, ScanBarcode, Search, X } from "lucide-react"
import type { Product } from "@/api/types"
import { ScannerView } from "@/components/scanner/scanner-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { findProduct, parseCode } from "@/lib/codes"
import { searchProducts } from "@/features/stock/stock-utils"
import { fill, formatCurrency } from "@/lib/format"
import copy from "./copy.json"

const t = copy.form
const RESULTS = 6

export function ProductPicker({ products, available, onAdd, invalid }: {
  products: Product[]
  /** Unidades que hay en la tienda del pedido; null si todavía no se sabe de cuál sale. */
  available: (sku: string) => number | null
  /** Suma una unidad y devuelve cuántas quedaron. */
  onAdd: (product: Product) => number
  invalid: boolean
}) {
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  const results = searchProducts(products, query).slice(0, RESULTS)

  const add = (product: Product) => {
    setResult({ ok: true, text: fill(t.scanned, { name: product.name, quantity: onAdd(product) }) })
    setQuery("")
    setOpen(false)
  }
  const onCode = (text: string) => {
    const target = parseCode(text)
    const product = target.kind === "product" && findProduct(products, target.code)
    if (product) add(product)
    else setResult({ ok: false, text: t.unknown })
    return !!product
  }

  return (
    <div className="flex flex-col gap-2" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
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
            aria-label={t.search}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "f-items-help" : undefined}
            placeholder={t.search}
            autoComplete="off"
            enterKeyHint="done"
            className="h-10 scroll-mt-20 pl-9 in-[[role=dialog]]:scroll-mt-4"
            onFocus={e => {
              setOpen(true)
              // Con el teclado del celular abierto, los resultados tienen que quedar a la vista.
              if (window.matchMedia("(pointer: coarse)").matches) e.currentTarget.scrollIntoView({ block: "start", behavior: "smooth" })
            }}
            onChange={e => { setQuery(e.target.value); setOpen(true) }}
            onKeyDown={e => {
              if (e.key !== "Enter") return
              e.preventDefault()
              const product = findProduct(products, query) ?? (query.trim() ? results[0] : undefined)
              if (product) add(product)
            }}
          />
        </div>
        <Button variant="outline" className="h-10 px-3" aria-label={t.scan} onClick={() => setScanning(true)}>
          <ScanBarcode />
        </Button>
      </div>
      {open && (
        // mousedown: el foco queda en el buscador y la lista no se cierra antes del toque.
        <ul className="flex flex-col divide-y rounded-lg bg-background ring-1 ring-foreground/10" onMouseDown={e => e.preventDefault()}>
          {results.map(p => {
            const n = available(p.sku)
            return (
              <li key={p.sku}>
                <button type="button" onClick={() => add(p)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="min-w-0 flex-1">
                    <span className="block wrap-anywhere text-pretty">{p.name}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {p.price !== null && formatCurrency(p.price)}{p.price !== null && n !== null && " · "}{n !== null && fill(t.available, { count: n })}
                    </span>
                  </span>
                  <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            )
          })}
          {!results.length && <li className="px-3 py-3 text-sm text-muted-foreground">{t.noResults}</li>}
        </ul>
      )}
    </div>
  )
}
