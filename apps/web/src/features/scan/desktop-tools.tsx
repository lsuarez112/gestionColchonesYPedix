// En la computadora no hay con qué apuntar: se busca por nombre, y el QR pasa esta pantalla al celular.
import { useState } from "react"
import { Smartphone } from "lucide-react"
import type { Product } from "@/api"
import { CodeImage } from "@/components/domain/code-image"
import { SearchField } from "@/components/domain/search-field"
import { searchProducts } from "@/features/stock/stock-utils"
import { fill } from "@/lib/format"
import { stockOf } from "@/lib/stock"
import copy from "./copy.json"

const t = copy.desktop
const MAX_RESULTS = 6
// Desde otro equipo, "localhost" es ese otro equipo: el QR no llevaría a ningún lado.
const SHAREABLE = !["localhost", "127.0.0.1"].includes(window.location.hostname)

export function DesktopTools({ products, storeId, onPick }: { products: Product[]; storeId: string; onPick: (sku: string) => void }) {
  const [query, setQuery] = useState("")
  const results = query.trim() ? searchProducts(products, query).slice(0, MAX_RESULTS) : []

  return (
    <div className="flex flex-col gap-4">
      <div>
        <SearchField label={t.search} value={query} onChange={setQuery} />
        {query.trim() && (
          <ul className="mt-2 flex flex-col divide-y overflow-hidden rounded-xl bg-panel text-sm shadow-card ring-1 ring-foreground/10">
            {results.map(p => (
              <li key={p.sku}>
                <button
                  type="button"
                  onClick={() => { setQuery(""); onPick(p.sku) }}
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block font-mono text-xs text-muted-foreground">{p.sku}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{fill(copy.draft.available, { n: stockOf(p, storeId).available })}</span>
                </button>
              </li>
            ))}
            {!results.length && <li className="px-3.5 py-3 text-muted-foreground">{t.none}</li>}
          </ul>
        )}
      </div>

      <section className="flex items-center gap-4 rounded-xl bg-panel p-4 text-sm shadow-card ring-1 ring-foreground/10">
        {SHAREABLE
          ? <CodeImage type="qr" value={`${window.location.origin}/escanear`} label={t.qr} className="size-24 shrink-0 rounded-md p-1.5" />
          : <Smartphone className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <div className="flex flex-col gap-1">
          <h2 className="font-semibold">{t.title}</h2>
          <p className="text-[0.8125rem] text-pretty text-muted-foreground">{SHAREABLE ? t.scanQr : t.openThere}</p>
        </div>
      </section>
    </div>
  )
}
