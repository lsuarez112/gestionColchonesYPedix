import type { Product } from "@/api/types"

/** Para buscar sin acentos ni mayúsculas; "140x190" encuentra "140×190". */
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("×", "x")

/** Artículos que tienen todas las palabras en el nombre, el SKU o el código de fábrica. */
export function searchProducts<P extends Product>(products: P[], query: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  return products.filter(p => {
    const text = normalize(`${p.name} ${p.sku} ${p.barcode ?? ""}`)
    return words.every(w => text.includes(w))
  })
}

/** Lo que falta para cumplir los pedidos, y si alguna tienda está bajo el mínimo. Tienda por tienda: lo que
 *  sobra en una no tapa lo que falta en otra. */
export function stockProblem(product: Product, storeIds: string[]) {
  const available = product.stock.filter(s => storeIds.includes(s.storeId)).map(s => s.onHand - s.reserved)
  return {
    missing: available.reduce((n, a) => n + Math.max(0, -a), 0),
    low: product.active && available.some(a => a < product.minStock),
  }
}
