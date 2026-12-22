import type { Product } from "@/api/types"
import { stockOf } from "@/lib/stock-levels"

/** Para buscar sin acentos ni mayúsculas; "140x190" encuentra "140×190". */
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("×", "x")

/** Artículos que tienen todas las palabras en el nombre, el SKU o el código de fábrica. */
export function searchProducts<P extends Product>(products: P[], query: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  return products.filter(p => {
    const text = normalize(`${p.name} ${p.sku} ${p.barcode ?? ""} ${p.variants.map(v => v.name).join(" ")}`)
    return words.every(w => text.includes(w))
  })
}

/** Lo que falta para cumplir los pedidos, y si alguna tienda está bajo el mínimo. Lo que sobra
 *  en una tienda (o de una variante) no tapa lo que falta en otra; el mínimo es del artículo, sumando variantes. */
export function stockProblem(product: Product, storeIds: string[]) {
  const parts: (number | null)[] = [null, ...product.variants.map(v => v.id)]
  return {
    missing: storeIds.flatMap(id => parts.map(part => stockOf(product, id, part).available)).reduce((n, a) => n + Math.max(0, -a), 0),
    low: product.active && storeIds.some(id => stockOf(product, id).available < product.minStock),
  }
}
