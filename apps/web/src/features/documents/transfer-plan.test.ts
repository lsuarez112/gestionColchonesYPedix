import assert from "node:assert/strict"
import { test } from "node:test"
import type { Product, StockDocument } from "../../api/types.ts"
import { bestOrigin, pendingNeeds } from "./transfer-plan.ts"

const levels = (stock: Record<string, [number, number]>) => Object.entries(stock).map(([storeId, [onHand, reserved]]) => ({ storeId, onHand, reserved }))
const product = (sku: string, stock: Record<string, [number, number]>) => ({ sku, stock: levels(stock), variants: [] }) as unknown as Product

const products = [
  product("A", { centro: [5, 4], norte: [2, 0], sur: [9, 9] }),
  product("B", { centro: [3, 0], norte: [0, 2], sur: [0, 0] }),
]

test("propone la tienda que más unidades cubre, sin pasar su disponible", () => {
  const best = bestOrigin([{ sku: "A", missing: 2 }, { sku: "B", missing: 2 }], products, ["norte", "centro", "sur"])
  assert.equal(best?.storeId, "centro")
  assert.deepEqual(best?.items, [{ sku: "A", variantId: null, quantity: 1 }, { sku: "B", variantId: null, quantity: 2 }])
})

test("de un artículo con variantes manda solo de la que falta", () => {
  const variant = (id: number, stock: Record<string, [number, number]>) => ({ id, name: `${id}`, price: null, active: true, stock: levels(stock) })
  const mattress = { ...product("C", { centro: [9, 0], norte: [2, 0] }), variants: [variant(1, { centro: [8, 0], norte: [0, 0] }), variant(2, { centro: [1, 0], norte: [2, 0] })] }
  const best = bestOrigin([{ sku: "C", variantId: 2, missing: 2 }], [mattress], ["centro", "norte"])
  assert.deepEqual(best, { storeId: "norte", items: [{ sku: "C", variantId: 2, quantity: 2 }], units: 2 })
})

test("sin disponible en ningún lado, no propone nada", () => {
  assert.equal(bestOrigin([{ sku: "A", missing: 1 }], products, ["sur"]), null)
})

test("no pide de nuevo lo que ya viene en camino para el pedido", () => {
  const documents = [
    { orderId: 7, status: "in_transit", items: [{ sku: "A", name: "", quantity: 1 }] },
    { orderId: 7, status: "cancelled", items: [{ sku: "A", name: "", quantity: 1 }] },
    { orderId: 8, status: "pending", items: [{ sku: "A", name: "", quantity: 1 }] },
  ] as StockDocument[]
  assert.deepEqual(pendingNeeds([{ sku: "A", missing: 3 }], documents, 7), [{ sku: "A", missing: 2 }])
  assert.deepEqual(pendingNeeds([{ sku: "A", missing: 1 }], documents, 7), [])
})
