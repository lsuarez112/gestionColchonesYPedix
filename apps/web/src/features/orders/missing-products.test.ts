import assert from "node:assert/strict"
import { test } from "node:test"
import type { PedixPendingOrder } from "../../api/types.ts"
import { missingProducts } from "./missing-products.ts"

const order = (pedixOrderId: string, establishmentId: string, items: [productId: string, presentation: string, sku: string | null][]) =>
  ({ pedixOrderId, establishmentId, sellerId: null, items: items.map(([productId, presentation, sku]) => ({ productId, presentation, name: productId, quantity: 2, sku, variantId: null })) }) as unknown as PedixPendingOrder

test("un producto en varios pedidos se vincula una vez, y cada cuenta y presentación aparte", () => {
  const missing = missingProducts([
    order("1", "A", [["colchon", "2p", null], ["almohada", "", "ALM"]]),
    order("2", "A", [["colchon", "2p", null], ["colchon", "1p", null], ["colchon", "2p", null]]),
    order("1", "B", [["colchon", "2p", null]]),
  ])
  assert.deepEqual(missing.map(m => [m.establishmentId, m.presentation, m.quantity, m.orders]), [["A", "2p", 6, ["1", "2"]], ["A", "1p", 2, ["2"]], ["B", "2p", 2, ["1"]]])
})
