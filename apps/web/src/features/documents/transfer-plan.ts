import type { Product, StockDocument } from "@/api/types"
import { stockOf } from "../../lib/stock-levels.ts"
import { lineKey } from "../orders/order-rules.ts"

export interface Need {
  sku: string
  variantId?: number | null
  missing: number
}

/** Lo que falta para un pedido, sin lo que ya viene en traslados abiertos para ese mismo pedido. */
export function pendingNeeds(needs: Need[], documents: StockDocument[], orderId: number): Need[] {
  const coming = documents
    .filter(d => d.orderId === orderId && (d.status === "pending" || d.status === "in_transit"))
    .flatMap(d => d.items)
  return needs
    .map(need => ({ ...need, missing: need.missing - coming.filter(i => lineKey(i) === lineKey(need)).reduce((n, i) => n + i.quantity, 0) }))
    .filter(n => n.missing > 0)
}

/** Cuánto de lo que falta puede mandar una tienda sin quedar en negativo. */
export function coverage(needs: Need[], products: Product[], storeId: string) {
  return needs.flatMap(({ sku, variantId = null, missing }) => {
    const product = products.find(p => p.sku === sku)
    const quantity = Math.min(missing, product ? stockOf(product, storeId, variantId).available : 0)
    return quantity > 0 ? [{ sku, variantId, quantity }] : []
  })
}

/** La tienda que más cubre; null si ninguna tiene nada de lo que falta. */
export function bestOrigin(needs: Need[], products: Product[], storeIds: string[]) {
  let best: { storeId: string; items: ReturnType<typeof coverage>; units: number } | null = null
  for (const storeId of storeIds) {
    const items = coverage(needs, products, storeId)
    const units = items.reduce((n, i) => n + i.quantity, 0)
    if (units > (best?.units ?? 0)) best = { storeId, items, units }
  }
  return best
}
